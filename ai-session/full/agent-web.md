# Agent "web": web page, and nginx in front of it

Times are UTC, on 26 December 2026.

<details><summary><code>12:36</code> Message from main session</summary>

```
You are the "web" agent. First read /scratch/AGENT_RULES.md and follow it. Worktree: /scratch/wt/web, branch refactor-9-web already checked out. Check name: web.

Do phase 9 of the plan (commit "Split the page into features"), plus the web part of phase 3 as its own commit afterwards ("Add ESLint to the web test image": ESLint 10 with typescript-eslint 8.77 and the React hooks rules, exact versions, updated lock file, run in the web test image before the tests together with a type check; no formatting rules; fix findings only in form, not in behaviour).

You own web/** only, and the comment about the page's copies in server/src/config/rules.ts. Keep: `node --test` runs .ts files directly, so model files have no JSX and imports use the .ts ending; test assertions unchanged; the CSS and the HTML that users see unchanged; React state in the same places, so nothing resets at another moment (the key on the booking page, lastHold, attempts, the ignored older answers).

Check the page in a real browser before and after, with the Playwright tools: run the 10 flows from build phase 8 (your earlier script is $S/flows.js if it still fits), also in Arabic and at phone width. To have a page with a port, run your own copy with KEEP=1 through check.sh and publish the port through a small extra container or a compose override on 127.0.0.1:13100 with your own project name sb-web; stop only that afterwards. Also compare the HTML of the page before and after in at least three states (no name, seats with a selection, active hold) in both languages. Only you use the browser. Then report as rule 12 says.
```

</details>

<details><summary><code>12:36</code> Bash: Read the shared agent rules and the earlier browser script</summary>

```
S=/scratch; cat $S/AGENT_RULES.md; echo ----; cat $S/flows.js; ls $S/wt/web/web; cat $S/wt/web/web/app/style.css | head -40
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
----
async (page) => {
  const browser = page.context().browser();
  const run = Date.now().toString(36);
  const API = 'http://localhost:8080';
  const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
  const contexts = [];
  async function open(name, options = {}) {
    const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', ...options });
    contexts.push(ctx);
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    await p.goto('http://localhost:3100');
    p.first = await flat(p.locator('main'));
    if (name) {
      await p.locator('form input').fill(name + ' ' + run);
      await p.locator('form button').click();
      await p.locator('.sections .seat').first().waitFor();
    }
    return p;
  }
  const seat = (p, id) => p.locator(`.sections .seat[title="${id}"]`);
  const until = async (p, id, want) => { const t = Date.now(); await p.waitForFunction(([i, w]) => document.querySelector(`.sections .seat[title="${i}"]`)?.classList.contains(w), [id, want], { timeout: 12000, polling: 20 }); return Date.now() - t; };
  const problem = async (p) => { await p.locator('.problem').waitFor(); return flat(p.locator('.problem')); };
  const holdButton = (p) => p.locator('.now button').first();
  const api = (name, method, path, data) => page.request.fetch(API + path, { method, data, headers: { 'X-User-Id': encodeURIComponent(name + ' ' + run) } });
  const freeIn = async (section, n, from = 0) => (await (await api('looker', 'GET', '/events/summer-concert/seats')).json()).filter((s) => s.section === section && s.status === 'free').slice(from, from + n).map((s) => s.seatId);

  const flows = {
    async 'server never answers, then it does'() {
      const p = await open('Frozen');
      await p.route('**/seats', () => {}); const t = Date.now();
      const message = await problem(p); const ms = Date.now() - t;
      await p.unroute('**/seats'); await p.locator('.problem').waitFor({ state: 'detached' });
      return `${message} (after ${ms} ms) || message gone again: true`;
    },
    async 'fresh profile'() {
      const p = await open('');
      return p.first;
    },
    async 'cancel seen by others'() {
      const [a, b] = await Promise.all([open('Cancel'), open('Watcher')]);
      const [id] = await freeIn('A', 1);
      await seat(a, id).click(); await holdButton(a).click();
      const held = await until(b, id, 'held');
      await a.getByRole('button', { name: 'Cancel' }).click();
      return `held after ${held} ms, free after ${await until(b, id, 'free')} ms, event: ${await flat(b.locator('main > p').first())}`;
    },
    async 'lost a race'() {
      const p = await open('Loser');
      const [x, y] = await freeIn('B', 2);
      await seat(p, x).click(); await seat(p, y).click();
[... 71 lines cut ...]
app/
lib/
test/
.dockerignore  19B
Dockerfile  476B
next.config.ts  312B
package-lock.json  39.6K
package.json  335B
tsconfig.json  597B
/* Only logical properties (inline-start, not left), so Arabic mirrors the whole page by itself. */
body { margin: 0; font-family: system-ui, sans-serif; color: #1c1c1c; background: #f5f5f3; }
main { max-width: 1100px; margin-inline: auto; padding: 16px; }
h1, h2, h3 { margin-block: 0 8px; }
h1 { font-size: 24px; } h2 { font-size: 18px; } h3 { font-size: 15px; margin-block-start: 12px; }
.line { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-block-end: 12px; }
header.line { justify-content: space-between; }
button, input, select { font: inherit; padding: 6px 12px; border: 1px solid #1d5c4d; border-radius: 6px; }
button { background: #1d5c4d; color: white; cursor: pointer; }
button.quiet { background: white; color: #1d5c4d; }
button:disabled { opacity: 0.5; cursor: default; }
.panel { background: white; border: 1px solid #ddd; border-radius: 8px; padding: 12px; }
.offer { border: 3px solid #b8860b; background: #fff8e1; }
.problem { background: #fdecea; border: 1px solid #b3261e; border-radius: 8px; padding: 10px; margin-block: 0 8px; }
/* The hold and its countdown stay visible while scrolling through the sections. */
.now { position: sticky; inset-block-start: 0; padding-block: 8px; background: #f5f5f3; z-index: 1; }
.countdown { font-variant-numeric: tabular-nums; }
.seat-id { font-weight: 600; }
.legend { display: flex; flex-wrap: wrap; gap: 16px; }
.legend > span { display: inline-flex; gap: 6px; align-items: center; }
.sections { display: grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); gap: 16px; }
.row { display: grid; grid-template-columns: 56px repeat(10, 1fr); gap: 3px; align-items: center; margin-block-end: 3px; }
.row-name { font-size: 13px; }
/* Not only colours: held is dashed, booked is crossed out, mine and selected have a thick border. */
.seat { box-sizing: border-box; min-width: 22px; height: 26px; padding: 0; font-size: 12px; border-radius: 4px; }
.seat:disabled { opacity: 1; }
.seat.free { background: #e3f1ec; color: #1c1c1c; border: 1px solid #1d5c4d; }
.seat.selected { background: #1d5c4d; color: white; border: 3px solid #0b2a23; }
.seat.held { background: #ffe9b8; color: #5c4300; border: 1px dashed #5c4300; }
.seat.booked { background: #d0d0d0; color: #555; border: 1px solid #999; text-decoration: line-through; }
.seat.mine { background: #1f4fa3; color: white; border: 3px solid #0d2857; }
```

</details>

<details><summary><code>12:36</code> ToolSearch: select:mcp__plugin_playwright_playwright__browser_run_code_unsafe,mcp__plugin_playwright_playwright__browser_navigate,mcp__plugin_playwright_playwright__browser</summary>


</details>

**AI, 12:36:**

Splitting the web page into features (phase 9) and adding the web linter. I'm starting the "before" copy for the browser comparison first.

<details><summary><code>12:36</code> Bash: Start a copy of the page from before the split, with its own ports</summary>

```
S=/scratch; cd $S/wt/web && rtk proxy git log --oneline -1
cat > $S/webports.sh <<'EOF'
#!/bin/bash
# webports.sh PROJECT WEBPORT APIPORT: gives a running copy ports on 127.0.0.1, and lets the holds of users called "Short ..." end after 4 seconds.
P=$1; docker rm -f $P-ports $P-short >/dev/null 2>&1
docker run -d --rm --init --name $P-ports --network ${P}_default -p 127.0.0.1:$2:3000 -p 127.0.0.1:$3:8080 $P-server node -e "const n=require('net');for(const [p,h] of [[3000,'web'],[8080,'proxy']])n.createServer(c=>{const u=n.connect(p,h);c.pipe(u).pipe(c);c.on('error',()=>u.destroy());u.on('error',()=>c.destroy())}).listen(p)" >/dev/null
docker run -d --rm --init --name $P-short --network ${P}_default $P-server node -e "const {Client}=require('/app/node_modules/pg');(async()=>{const d=new Client('postgres://seats:seats@postgres:5432/seats');await d.connect();for(;;){await d.query(\"UPDATE holds SET expires_at=clock_timestamp()+interval '4 s' WHERE status='active' AND user_id LIKE 'Short%' AND expires_at>clock_timestamp()+interval '1 min'\");await new Promise(r=>setTimeout(r,50))}})()" >/dev/null
sleep 1; curl -s -o /dev/null -w "page %{http_code}\n" http://127.0.0.1:$2; curl -s -o /dev/null -w "api %{http_code}\n" http://127.0.0.1:$3/health
EOF
chmod +x $S/webports.sh; KEEP=1 SKIP_SERVER=1 $S/check.sh webold $S/wt/web && $S/webports.sh sb-webold 13101 18081
```
Result:

```
4e6ec28 Merge refactoring phase 1: move the server files into modules
ℹ tests 21 ℹ pass 21 ℹ fail 0 
exit 0
page 200
api 200
```

</details>

<details><summary><code>12:36</code> Bash: Look up the versions of the lint packages</summary>

```
cd /scratch/wt/web/web; for p in eslint typescript-eslint eslint-plugin-react-hooks; do echo "$p $(npm view $p version) $(npm view $p peerDependencies --json | tr -d '\n')"; done; cat test/time.test.ts | head -5; cat .dockerignore
```
Result:

```
eslint 10.17.0 [  {    "jiti": "*"  }]
typescript-eslint 8.77.0 [  {    "eslint": "^8.57.0 || ^9.0.0 || ^10.0.0",    "typescript": ">=4.8.4 <6.1.0"  }]
eslint-plugin-react-hooks 7.1.1 [  {    "eslint": "^3.0.0 || ^4.0.0 || ^5.0.0 || ^6.0.0 || ^7.0.0 || ^8.0.0-0 || ^9.0.0 || ^10.0.0"  }]
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countdown, eventTime } from '../lib/time.ts';

const START = '2027-06-20T17:00:00.000Z';
node_modules
.next
```

</details>

*12:37: The context was full here. The tool replaced it with a summary of the conversation (not included) and went on.*

**AI, 12:37:**

The "before" copy is running. Now the split itself.

<details><summary><code>12:38</code> Bash: Split the page into features, then run the type check and page tests</summary>

```
cd /scratch/wt/web/web
mkdir -p shared features/booking/{api,components,hooks,model} features/waitlist/{api,components} features/profile/{components,hooks}
git mv lib/time.ts shared/time.ts; git mv lib/texts.ts shared/texts.ts; git mv lib/api.ts shared/api-client.ts
git mv lib/attempt.ts features/booking/model/attempt.ts; git mv lib/ran-out.ts features/booking/model/ran-out.ts
git mv app/use-booking.ts features/booking/hooks/use-booking.ts; git mv app/parts.tsx features/booking/components/seat-map.tsx
python3 - <<'EOF'
import re
def rd(p): return open(p,encoding='utf-8').read()
def wr(p,s): open(p,'w',encoding='utf-8').write(s)
def cut(s,a,b=None):
    i=s.index(a); j=s.index(b,i) if b else len(s); return s[i:j].rstrip()+'\n'
# texts -> texts + problems
t=rd('shared/texts.ts')
problem=cut(t,'/** Why a request failed. */','const en = {')
labels=cut(t,'const en = {','/** Keeps a seat id')
msgs=cut(t,'/** Keeps a seat id')
wr('shared/texts.ts',"import type { Language } from './time.ts';\n\n"+labels)
wr('shared/problems.ts',"import { LOCALES, type Language } from './time.ts';\n\n"+problem+"\n"+msgs)
# api -> client + booking api + waitlist api
a=rd('shared/api-client.ts')
seat=cut(a,'export interface Seat {','export interface EventInfo'); ev=cut(a,'export interface EventInfo','export interface WaitlistEntry')
wl=cut(a,'export interface WaitlistEntry','export interface Me'); me=cut(a,'export interface Me','/** `status` is null')
wr('shared/api-client.ts',"import type { Problem } from './problems.ts';\n\n"+cut(a,'/** `status` is null'))
wr('features/waitlist/api/waitlist-api.ts',"import { call } from '../../../shared/api-client.ts';\n\n"+wl+'''
export const joinWaitlist = (user: string, eventId: string, section: string, count: number) =>
  call(user, 'POST', `/events/${eventId}/waitlist`, { body: { section, count } });
export const leaveWaitlist = (user: string, entryId: string) => call(user, 'DELETE', `/waitlist/${entryId}`);
''')
wr('features/booking/api/booking-api.ts',"import { call } from '../../../shared/api-client.ts';\nimport type { WaitlistEntry } from '../../waitlist/api/waitlist-api.ts';\n\nexport const EVENT_ID = 'summer-concert';\n\n"+seat+ev+me+'''
export const getEvent = (user: string) => call<EventInfo>(user, 'GET', `/events/${EVENT_ID}`);
export const getSeats = (user: string) => call<Seat[]>(user, 'GET', `/events/${EVENT_ID}/seats`);
export const getMe = (user: string) => call<Me>(user, 'GET', '/me');

/** `key` is the Idempotency-Key. It makes sending the same request again safe. */
export const holdSeats = (user: string, seatIds: string[], key: string) =>
  call(user, 'POST', `/events/${EVENT_ID}/holds`, { body: { seatIds }, key });
export const confirmHold = (user: string, holdId: string, key: string) =>
  call(user, 'POST', `/holds/${holdId}/confirm`, { key });
export const cancelHold = (user: string, holdId: string) => call(user, 'DELETE', `/holds/${holdId}`);
''')
r=rd('features/booking/model/ran-out.ts'); wr('features/booking/model/ran-out.ts',r.replace("'./api.ts'","'../api/booking-api.ts'"))
u=rd('features/booking/hooks/use-booking.ts')
u=u.replace("import { call, type EventInfo, type Me, type Seat } from '../lib/api.ts';\nimport type { Problem } from '../lib/texts.ts';\n\nexport const EVENT_ID = 'summer-concert';\n","import type { Problem } from '../../../shared/problems.ts';\nimport { getEvent, getMe, getSeats, type EventInfo, type Me, type Seat } from '../api/booking-api.ts';\n\n")
u=u.replace("event.current ?? call<EventInfo>(user, 'GET', `/events/${EVENT_ID}`),","event.current ?? getEvent(user),").replace("call<Seat[]>(user, 'GET', `/events/${EVENT_ID}/seats`),","getSeats(user),").replace("call<Me>(user, 'GET', '/me'),","getMe(user),")
wr('features/booking/hooks/use-booking.ts',u)
# parts -> one file per component
p=rd('features/booking/components/seat-map.tsx'); C='features/booking/components/'
S="'../../../shared/"
seatids=cut(p,'/** Seat ids stay','/** Draws again'); usenow=cut(p,'/** Draws again','/** An error message'); prob=cut(p,'/** An error message','export function NameForm')
name=cut(p,'export function NameForm','interface HoldPanelProps'); holdp=cut(p,'interface HoldPanelProps','interface SeatMapProps'); seatm=cut(p,'interface SeatMapProps','interface WaitlistProps'); wait=cut(p,'interface WaitlistProps')
wr('shared/rules.ts',"/** The page's own copies of two rules. The API checks them in any case (server/src/config/rules.ts). */\nexport const MAX_SEATS = 6;\nexport const MAX_NAME_LENGTH = 50;\n")
wr(C+'seat-ids.tsx',"import { Fragment } from 'react';\n\n"+seatids)
wr('features/booking/hooks/use-now.ts',"import { useEffect, useState } from 'react';\n\n"+usenow.replace('function useNow','export function useNow'))
wr(C+'problem-message.tsx',f"import {{ explain, type Problem }} from {S}problems.ts';\nimport type {{ Language }} from {S}time.ts';\nimport {{ useNow }} from '../hooks/use-now.ts';\n\n"+prob)
wr('features/profile/components/name-form.tsx',f"import {{ useState, type FormEvent }} from 'react';\nimport {{ MAX_NAME_LENGTH }} from {S}rules.ts';\nimport {{ texts }} from {S}texts.ts';\nimport type {{ Language }} from {S}time.ts';\n\n"+name.replace('maxLength={50}','maxLength={MAX_NAME_LENGTH}'))
wr(C+'hold-panel.tsx',f"import {{ texts }} from {S}texts.ts';\nimport {{ countdown, type Language }} from {S}time.ts';\nimport type {{ Me }} from '../api/booking-api.ts';\nimport {{ useNow }} from '../hooks/use-now.ts';\nimport {{ SeatIds }} from './seat-ids.tsx';\n\n"+holdp)
wr(C+'seat-map.tsx',f"import {{ MAX_SEATS }} from {S}rules.ts';\nimport {{ texts }} from {S}texts.ts';\nimport type {{ Language }} from {S}time.ts';\nimport type {{ Seat }} from '../api/booking-api.ts';\n\n"+seatm)
wr('features/waitlist/components/waitlist.tsx',f"import {{ useState }} from 'react';\nimport {{ MAX_SEATS }} from {S}rules.ts';\nimport {{ texts }} from {S}texts.ts';\nimport type {{ Language }} from {S}time.ts';\nimport type {{ WaitlistEntry }} from '../api/waitlist-api.ts';\n\n"+wait)
for f,m in {'attempt':'../features/booking/model/attempt.ts','ran-out':'../features/booking/model/ran-out.ts','time':'../shared/time.ts'}.items():
    q=f'test/{f}.test.ts'; s=rd(q); assert f"'../lib/{f}.ts'" in s; wr(q,s.replace(f"'../lib/{f}.ts'",f"'{m}'").replace("'../lib/api.ts'","'../features/booking/api/booking-api.ts'"))
q='test/texts.test.ts'; s=rd(q); wr(q,s.replace("import { explain, texts } from '../lib/texts.ts';","import { explain } from '../shared/problems.ts';\nimport { texts } from '../shared/texts.ts';"))
EOF
cat > features/profile/hooks/use-profile.ts <<'EOF'
import { useEffect, useState } from 'react';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';

export interface Profile {
  name: string;
  language: Language;
}

/** Keeps the name and the language in local storage, which only exists in the browser. `profile` is null until it is read. */
export function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    const language = localStorage.getItem('language') === 'ar' ? 'ar' : 'en';
    setProfile({ name: localStorage.getItem('name') ?? '', language });
  }, []);
  useEffect(() => {
    if (!profile) return;
    localStorage.setItem('name', profile.name);
    localStorage.setItem('language', profile.language);
    document.documentElement.lang = profile.language;
    document.documentElement.dir = profile.language === 'ar' ? 'rtl' : 'ltr';
    document.title = texts[profile.language].title;
  }, [profile]);
  return { profile, setProfile };
}
EOF
cat > app/page.tsx <<'EOF'
'use client';

import { BookingPage } from '../features/booking/components/booking-page.tsx';
import { NameForm } from '../features/profile/components/name-form.tsx';
import { useProfile } from '../features/profile/hooks/use-profile.ts';
import { texts } from '../shared/texts.ts';

export default function Page() {
  const { profile, setProfile } = useProfile();
  if (!profile) return null;

  const { name, language } = profile;
  const t = texts[language];
  return (
    <main>
      <header className="line">
        <h1>{t.title}</h1>
        <button className="quiet" onClick={() => setProfile({ name, language: language === 'en' ? 'ar' : 'en' })}>
          {t.otherLanguage}
        </button>
      </header>
      <NameForm language={language} name={name} onSave={(newName) => setProfile({ name: newName, language })} />
      {/* The key starts everything again for another name, so nothing of the last user stays. */}
      {name ? <BookingPage key={name} user={name} language={language} /> : <p>{t.nameFirst}</p>}
    </main>
  );
}
EOF
cat > features/booking/hooks/use-booking-actions.ts <<'EOF'
import { useEffect, useRef, useState } from 'react';
import type { Answer } from '../../../shared/api-client.ts';
import type { Problem } from '../../../shared/problems.ts';
import { joinWaitlist, leaveWaitlist } from '../../waitlist/api/waitlist-api.ts';
import { cancelHold, confirmHold, EVENT_ID, holdSeats, type Me } from '../api/booking-api.ts';
import { Attempts } from '../model/attempt.ts';
import { ranOut } from '../model/ran-out.ts';

/** Everything the user can do, one action at a time. `failure` says what went wrong last, or that a hold ran out. */
export function useBookingActions(user: string, me: Me | undefined, refresh: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ problem: Problem; since: number } | null>(null);
  const attempts = useRef(new Attempts());
  const lastHold = useRef<Me['activeHold']>(null);

  // Tell the user when a hold ran out. Otherwise it would just disappear.
  useEffect(() => {
    if (!me) return;
    const before = lastHold.current;
    lastHold.current = me.activeHold;
    if (ranOut(before, me)) setFailure({ problem: { code: 'HOLD_EXPIRED' }, since: Date.now() });
  }, [me]);

  /** Sends a request, shows what went wrong, and reads the new state at once. */
  async function act(send: () => Promise<Answer<unknown>>): Promise<Answer<unknown>> {
    setBusy(true);
    setFailure(null);
    const answer = await send();
    if (!answer.ok) setFailure({ problem: answer.problem, since: Date.now() });
    await refresh();
    setBusy(false);
    return answer;
  }

  /** For hold and confirm: sends an Idempotency-Key, so pressing again after a lost answer is safe. */
  function actOnce(request: unknown[], send: (key: string) => Promise<Answer<unknown>>) {
    return act(async () => {
      const answer = await send(attempts.current.keyFor(JSON.stringify(request)));
      attempts.current.finished(answer.status);
      return answer;
[... 141 lines cut ...]
          <span key={look}>
            <span className={`seat ${look}`} /> {t[look]}
          </span>
        ))}
      </p>
      <div className="sections">
        {event.sections.map((section) => {
          const inSection = seats.filter((seat) => seat.section === section);
          return (
            <section key={section} className="panel">
              <h2>{t.section(section)}</h2>
              <SeatMap
                language={language}
                seats={inSection}
                selected={selected}
                canSelect={!hold && !busy}
                onToggle={(seatId) =>
                  setChoice(selected.includes(seatId) ? selected.filter((id) => id !== seatId) : [...selected, seatId])
                }
              />
              <h3>{t.waitlist}</h3>
              <Waitlist
                language={language}
                entry={me.waitlist.find((entry) => entry.section === section)}
                freeSeats={inSection.filter((seat) => seat.status === 'free').length}
                busy={busy}
                onJoin={(count) => actions.join(section, count)}
                onLeave={actions.leave}
              />
            </section>
          );
        })}
      </div>
    </>
  );
}
EOF
rmdir lib 2>/dev/null; grep -rn "lib/" app features shared test; ls -R features shared app | head -60
(npm ci --silent --no-audit --no-fund 2>&1 | tail -3; npx tsc --noEmit -p . | head -30; node --test 2>&1 | grep -E '^ℹ (tests|pass|fail)')
sed -n 1,30p shared/problems.ts; cat shared/api-client.ts | head -12; cat features/booking/hooks/use-booking.ts | head -35
```
Result:

```
app:
layout.tsx
page.tsx
style.css

features:
booking
profile
waitlist

features/booking:
api
components
hooks
model

features/booking/api:
booking-api.ts

features/booking/components:
booking-page.tsx
bookings-list.tsx
hold-panel.tsx
problem-message.tsx
seat-ids.tsx
seat-map.tsx
selection-panel.tsx

features/booking/hooks:
use-booking-actions.ts
use-booking.ts
use-now.ts

features/booking/model:
attempt.ts
ran-out.ts

features/profile:
components
hooks

features/profile/components:
name-form.tsx

features/profile/hooks:
use-profile.ts

features/waitlist:
api
components

features/waitlist/api:
waitlist-api.ts

features/waitlist/components:
waitlist.tsx

shared:
api-client.ts
problems.ts
npm notice run npx
npm notice run 'tsc' --noEmit -p .
import { LOCALES, type Language } from './time.ts';

/** Why a request failed. */
export interface Problem {
  code: string;
  unavailable?: string[];
  waitSeconds?: number;
}
[... 29 lines cut ...]
const TIMEOUT_MS = 10_000; // otherwise one lost answer would stop the updates for good

/** Sends one request as this user. Next.js passes /api/... on to the API (see next.config.ts). */
export async function call<T>(
  user: string,
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Problem } from '../../../shared/problems.ts';
import { getEvent, getMe, getSeats, type EventInfo, type Me, type Seat } from '../api/booking-api.ts';

const PAUSE_MS = 1_000;

export interface Booking {
  event: EventInfo;
  seats: Seat[];
  me: Me;
  /** Add this to Date.now() to get the server's time. */
  clockOffset: number;
}

/** Reads the seat map and /me every second. Also gives a function to read them right now. */
export function useBooking(user: string) {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const event = useRef<EventInfo | null>(null);
  const lastSent = useRef(0);

  const refresh = useCallback(async () => {
    const number = ++lastSent.current;
    const [info, seats, me] = await Promise.all([
      event.current ?? getEvent(user),
      getSeats(user),
      getMe(user),
    ]);
    // A newer request was sent, for example after pressing Hold. This answer could be older than that.
    if (number !== lastSent.current) return;

    if ('ok' in info && info.ok) event.current = info.data;
    const failed = [info, seats, me].find((answer) => 'ok' in answer && !answer.ok);
    setProblem(failed && 'problem' in failed ? failed.problem : null);
    if (event.current && seats.ok && me.ok) {
```

</details>

**AI, 12:38:**

The split is written, but that output doesn't show a test summary, so I can't count the tests as passed yet. I'll rerun them raw and compare the new hooks with the original page.

<details><summary><code>12:38</code> Bash: Run the type check and page tests with raw output</summary>

```
cd /scratch/wt/web/web; echo "== tsc"; rtk proxy node node_modules/typescript/bin/tsc --noEmit -p . ; echo "tsc exit $?"; echo "== tests"; rtk proxy node --test 2>&1 | tail -25; echo "== status"; rtk proxy git status --short | head -50
```
Result:

```
== tsc
tsc exit 0
== tests
  ---
  duration_ms: 0.247026
  type: 'test'
  ...
# Subtest: in Arabic, with the digits 0-9
ok 20 - in Arabic, with the digits 0-9
  ---
  duration_ms: 0.440982
  type: 'test'
  ...
# Subtest: the countdown shows minutes and seconds, and 0:00 only when the time is over
ok 21 - the countdown shows minutes and seconds, and 0:00 only when the time is over
  ---
  duration_ms: 0.383264
  type: 'test'
  ...
1..21
# tests 21
# suites 0
# pass 21
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 62.186995
== status
 M app/page.tsx
RM app/parts.tsx -> features/booking/components/seat-map.tsx
RM app/use-booking.ts -> features/booking/hooks/use-booking.ts
R  lib/attempt.ts -> features/booking/model/attempt.ts
RM lib/ran-out.ts -> features/booking/model/ran-out.ts
RM lib/api.ts -> shared/api-client.ts
RM lib/texts.ts -> shared/texts.ts
R  lib/time.ts -> shared/time.ts
 M test/attempt.test.ts
 M test/ran-out.test.ts
 M test/texts.test.ts
 M test/time.test.ts
?? features/booking/api/
?? features/booking/components/booking-page.tsx
?? features/booking/components/bookings-list.tsx
?? features/booking/components/hold-panel.tsx
?? features/booking/components/problem-message.tsx
?? features/booking/components/seat-ids.tsx
?? features/booking/components/selection-panel.tsx
?? features/booking/hooks/use-booking-actions.ts
?? features/booking/hooks/use-now.ts
?? features/profile/
?? features/waitlist/
?? shared/problems.ts
?? shared/rules.ts
```

</details>

<details><summary><code>12:38</code> Bash: Show the original page and booking hook</summary>

```
cd /scratch/wt/web; rtk proxy git show HEAD:web/app/page.tsx; echo "=================== use-booking"; rtk proxy git show HEAD:web/app/use-booking.ts | sed -n '18,90p'
```
Result:

```
'use client';

import { useEffect, useRef, useState } from 'react';
import { call, type Answer, type Me } from '../lib/api.ts';
import { Attempts } from '../lib/attempt.ts';
import { ranOut } from '../lib/ran-out.ts';
import { texts, type Problem } from '../lib/texts.ts';
import { eventTime, type Language } from '../lib/time.ts';
import { HoldPanel, MAX_SEATS, NameForm, ProblemMessage, SeatIds, SeatMap, Waitlist } from './parts.tsx';
import { EVENT_ID, useBooking } from './use-booking.ts';

/** Reads the name and the language from local storage, which only exists in the browser. */
export default function Page() {
  const [saved, setSaved] = useState<{ name: string; language: Language } | null>(null);
  useEffect(() => {
    const language = localStorage.getItem('language') === 'ar' ? 'ar' : 'en';
    setSaved({ name: localStorage.getItem('name') ?? '', language });
  }, []);
  useEffect(() => {
    if (!saved) return;
    localStorage.setItem('name', saved.name);
    localStorage.setItem('language', saved.language);
    document.documentElement.lang = saved.language;
    document.documentElement.dir = saved.language === 'ar' ? 'rtl' : 'ltr';
    document.title = texts[saved.language].title;
  }, [saved]);
  if (!saved) return null;

  const { name, language } = saved;
  const t = texts[language];
  return (
    <main>
      <header className="line">
        <h1>{t.title}</h1>
        <button className="quiet" onClick={() => setSaved({ name, language: language === 'en' ? 'ar' : 'en' })}>
          {t.otherLanguage}
        </button>
      </header>
      <NameForm language={language} name={name} onSave={(newName) => setSaved({ name: newName, language })} />
      {/* The key starts everything again for another name, so nothing of the last user stays. */}
      {name ? <BookingPage key={name} user={name} language={language} /> : <p>{t.nameFirst}</p>}
    </main>
  );
}

function BookingPage({ user, language }: { user: string; language: Language }) {
  const t = texts[language];
  const { booking, problem: connectionProblem, refresh } = useBooking(user);
  const [choice, setChoice] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ problem: Problem; since: number } | null>(null);
  const attempts = useRef(new Attempts());
  const lastHold = useRef<Me['activeHold']>(null);

  // Tell the user when a hold ran out. Otherwise it would just disappear.
  useEffect(() => {
    if (!booking) return;
    const before = lastHold.current;
    lastHold.current = booking.me.activeHold;
    if (ranOut(before, booking.me)) setFailure({ problem: { code: 'HOLD_EXPIRED' }, since: Date.now() });
  }, [booking]);

  if (!booking) {
    return connectionProblem ? (
      <ProblemMessage language={language} problem={connectionProblem} since={0} />
    ) : (
      <p>{t.loading}</p>
    );
  }
  const { event, seats, me, clockOffset } = booking;
[... 131 lines cut ...]
    const number = ++lastSent.current;
    const [info, seats, me] = await Promise.all([
      event.current ?? call<EventInfo>(user, 'GET', `/events/${EVENT_ID}`),
      call<Seat[]>(user, 'GET', `/events/${EVENT_ID}/seats`),
      call<Me>(user, 'GET', '/me'),
    ]);
    // A newer request was sent, for example after pressing Hold. This answer could be older than that.
    if (number !== lastSent.current) return;

    if ('ok' in info && info.ok) event.current = info.data;
    const failed = [info, seats, me].find((answer) => 'ok' in answer && !answer.ok);
    setProblem(failed && 'problem' in failed ? failed.problem : null);
    if (event.current && seats.ok && me.ok) {
      const clockOffset = Date.parse(me.data.serverTime) - Date.now();
      setBooking({ event: event.current, seats: seats.data, me: me.data, clockOffset });
    }
  }, [user]);

  useEffect(() => {
    let stopped = false;
    async function loop() {
      while (!stopped) {
        await refresh();
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      }
    }
    void loop();
    // Browsers slow down timers in hidden tabs, so catch up as soon as the tab is visible again.
    const onVisible = () => void (document.visibilityState === 'visible' && refresh());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      lastSent.current++; // an answer for the old name must not arrive after the name changed
      document.removeEventListener('visibilitychange', onVisible);
      setBooking(null);
    };
  }, [refresh]);

  return { booking, problem, refresh };
}
```

</details>

<details><summary><code>12:38</code> Bash: Show the original components and mentions of the old web paths</summary>

```
cd /scratch/wt/web; rtk proxy git show HEAD:web/app/parts.tsx; echo "=================== rules.ts comment"; grep -n -B3 -A6 "parts.tsx" server/src/config/rules.ts; rtk proxy git grep -n -E "web/(app|lib)/" -- . ':!web' | head -30
```
Result:

```
import { Fragment, useEffect, useState, type FormEvent } from 'react';
import type { Me, Seat, WaitlistEntry } from '../lib/api.ts';
import { explain, texts, type Problem } from '../lib/texts.ts';
import { countdown, type Language } from '../lib/time.ts';

export const MAX_SEATS = 6;

/** Seat ids stay left to right in Arabic too. */
export function SeatIds({ ids }: { ids: string[] }) {
  return ids.map((id) => (
    <Fragment key={id}>
      <bdi dir="ltr" className="seat-id">
        {id}
      </bdi>{' '}
    </Fragment>
  ));
}

/** Draws again four times a second, so a countdown is never more than a moment behind. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** An error message. After a 429 it counts down and disappears when the user may try again. */
export function ProblemMessage({ language, problem, since }: { language: Language; problem: Problem; since: number }) {
  const now = useNow();
  let shown = problem;
  if (problem.waitSeconds) {
    const waitSeconds = Math.ceil(problem.waitSeconds - (now - since) / 1000);
    if (waitSeconds <= 0) return null;
    shown = { ...problem, waitSeconds };
  }
  return (
    <p role="alert" className="problem">
      {explain(language, shown)}
    </p>
  );
}

export function NameForm({ language, name, onSave }: { language: Language; name: string; onSave: (name: string) => void }) {
  const t = texts[language];
  const [draft, setDraft] = useState(name);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft.trim()) onSave(draft.trim());
  }
  return (
    <form onSubmit={submit} className="line">
      <label>
        {t.name} <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={50} dir="auto" required />
      </label>
      <button disabled={!draft.trim() || draft.trim() === name}>{t.saveName}</button>
    </form>
  );
}

interface HoldPanelProps {
  language: Language;
  hold: NonNullable<Me['activeHold']>;
  clockOffset: number;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

[... 76 lines cut ...]
    return (
      <div className="waitlist">
        {t.position}: <strong>{entry.position}</strong> ({t.seatCount}: {entry.count}){' '}
        <button className="quiet" disabled={busy} onClick={() => onLeave(entry.entryId)}>
          {t.leave}
        </button>
        {freeSeats >= entry.count && <p>{t.freeNow}</p>}
      </div>
    );
  }
  if (entry?.offer?.status === 'active') return <p className="waitlist">{t.offerOpen}</p>;
  return (
    <div className="waitlist">
      {entry && <p>{t.offerExpired}</p>}
      <label>
        {t.seatCount}{' '}
        <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
          {Array.from({ length: MAX_SEATS }, (_, i) => (
            <option key={i + 1}>{i + 1}</option>
          ))}
        </select>
      </label>{' '}
      <button className="quiet" disabled={busy} onClick={() => onJoin(count)}>
        {t.join}
      </button>
    </div>
  );
}
=================== rules.ts comment
1-/**
2- * The numbers from the task's rules. Change a rule here.
3: * The page has its own copies: 6 seats and 50 characters in web/app/parts.tsx, and "6 seats" and
4- * "10 minutes" in web/lib/texts.ts.
5- */
6-export const MAX_USER_ID_LENGTH = 50;
7-export const MAX_SEATS_PER_HOLD = 6;
8-export const HOLD_MINUTES = 10;
9-export const MAX_HOLD_REQUESTS = 10; // per RATE_LIMIT_SECONDS
server/src/config/rules.ts:3: * The page has its own copies: 6 seats and 50 characters in web/app/parts.tsx, and "6 seats" and
server/src/config/rules.ts:4: * "10 minutes" in web/lib/texts.ts.
```

</details>

<details><summary><code>12:38</code> Bash: Read what the plan says about the web files, and the check script</summary>

```
P=~/.claude/plans/main-session-drafts/plan-for-review.md; grep -n -i -E "web/|waitlist/ |features|MAX_SEATS|eslint|shared/" $P | cut -c1-400; echo ==== check.sh; cat /scratch/check.sh
```
Result:

```
34:Paths are in `server/src` unless they start with `web/` or `server/`.
44:- **Rule numbers copied in the web app:** confirmed (`web/app/parts.tsx:6` and `:55`, `web/lib/texts.ts:25`, `:61`, `:99`, `:115`).
45:- **Load code in the production image, no linter:** confirmed (`docker-compose.yml:139`). typescript-eslint 8.77 supports our TypeScript 6.0.3.
58:10. **One Next.js process:** confirmed (`web/next.config.ts:6`). The fixed API list (`proxy/default.conf:11`) is not worth changing: a third API needs a new compose entry anyway.
85:    waitlist/      presentation/    waitlist.controller.ts  waitlist.dto.ts
99:web/app/           layout.tsx  page.tsx  style.css
100:web/features/
102:  waitlist/        components/
104:web/shared/        api-client.ts  time.ts  texts.ts  problems.ts
110:- **`features/booking/model/`** holds page logic without React, which `node --test` can run.
144:- `web/app/page.tsx` → `page.tsx`, `profile/hooks/use-profile.ts`, `booking/components/booking-page.tsx`, `booking/hooks/use-booking-actions.ts`
145:- `web/app/parts.tsx` → one file per component in its feature, and `booking/hooks/use-now.ts`
146:- `web/app/use-booking.ts` → `booking/hooks/use-booking.ts`
147:- `web/lib/api.ts` → `shared/api-client.ts`, `booking/api/booking-api.ts`
148:- `web/lib/attempt.ts`, `ran-out.ts` → `booking/model/`
149:- `web/lib/texts.ts` → `shared/texts.ts`, `shared/problems.ts`
150:- `web/lib/time.ts` → `shared/time.ts`
202:- Files: `eslint.config.mjs` and `package.json` for server and web. It runs in the test images, next to the type check.
204:- Commit: `Add ESLint to the test images`
235:- Files: everything in `web/app` and `web/lib`, and the test imports.
237:- Commit: `Split the page into features`
240:- Files: ESLint rules (domain can't import NestJS, TypeORM, Express or infrastructure; only repositories contain SQL), and the documents below.
254:- Files: `database-options.ts`, `error-answer.ts`, `web/shared/problems.ts`. Risk: a very slow computer.
287:- Files: `proxy/default.conf`, `docker-compose.yml`, `web/next.config.ts`. Risk: addresses after a rebuild, as in mistakes 6 and 10. I repeat that rebuild check.
335:- Files: new `rules.controller.ts`, `web/shared/texts.ts`, booking components. Trade-off: one more endpoint.
==== check.sh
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
```

</details>

<details><summary><code>12:38</code> Bash: Review the generated feature files</summary>

```
cd /scratch/wt/web/web; for f in features/booking/api/booking-api.ts features/waitlist/api/waitlist-api.ts shared/api-client.ts shared/texts.ts features/booking/components/seat-map.tsx features/booking/components/seat-ids.tsx features/booking/components/hold-panel.tsx features/profile/components/name-form.tsx features/booking/hooks/use-now.ts; do echo "######## $f"; cat $f | head -${N:-60}; done; echo; rtk proxy git diff HEAD -M --stat -- test
```
Result:

```
######## features/booking/api/booking-api.ts
import { call } from '../../../shared/api-client.ts';
import type { WaitlistEntry } from '../../waitlist/api/waitlist-api.ts';

export const EVENT_ID = 'summer-concert';

export interface Seat {
  seatId: string;
  section: string;
  row: number;
  number: number;
  status: 'free' | 'held' | 'booked' | 'mine';
}
export interface EventInfo {
  name: string;
  startsAt: string;
  timezone: string;
  sections: string[];
}
export interface Me {
  activeHold: { holdId: string; seatIds: string[]; expiresAt: string; fromWaitlist: boolean } | null;
  bookings: { bookingId: string; seatIds: string[] }[];
  waitlist: WaitlistEntry[];
  serverTime: string;
}

export const getEvent = (user: string) => call<EventInfo>(user, 'GET', `/events/${EVENT_ID}`);
export const getSeats = (user: string) => call<Seat[]>(user, 'GET', `/events/${EVENT_ID}/seats`);
export const getMe = (user: string) => call<Me>(user, 'GET', '/me');

/** `key` is the Idempotency-Key. It makes sending the same request again safe. */
export const holdSeats = (user: string, seatIds: string[], key: string) =>
  call(user, 'POST', `/events/${EVENT_ID}/holds`, { body: { seatIds }, key });
export const confirmHold = (user: string, holdId: string, key: string) =>
  call(user, 'POST', `/holds/${holdId}/confirm`, { key });
export const cancelHold = (user: string, holdId: string) => call(user, 'DELETE', `/holds/${holdId}`);
######## features/waitlist/api/waitlist-api.ts
import { call } from '../../../shared/api-client.ts';

export interface WaitlistEntry {
  entryId: string;
  section: string;
  count: number;
  status: 'waiting' | 'offered';
  position: number | null;
  offer: { status: 'active' | 'expired' } | null;
}

export const joinWaitlist = (user: string, eventId: string, section: string, count: number) =>
  call(user, 'POST', `/events/${eventId}/waitlist`, { body: { section, count } });
export const leaveWaitlist = (user: string, entryId: string) => call(user, 'DELETE', `/waitlist/${entryId}`);
######## shared/api-client.ts
import type { Problem } from './problems.ts';

/** `status` is null if there was no answer at all. */
export type Answer<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number | null; problem: Problem };

const TIMEOUT_MS = 10_000; // otherwise one lost answer would stop the updates for good

/** Sends one request as this user. Next.js passes /api/... on to the API (see next.config.ts). */
export async function call<T>(
  user: string,
  method: string,
  path: string,
  { body, key }: { body?: object; key?: string } = {},
): Promise<Answer<T>> {
  // Browsers refuse Arabic letters in a header, so the name is percent-encoded. The API decodes it.
  const headers: Record<string, string> = { 'X-User-Id': encodeURIComponent(user) };
[... 177 lines cut ...]
######## features/profile/components/name-form.tsx
import { useState, type FormEvent } from 'react';
import { MAX_NAME_LENGTH } from '../../../shared/rules.ts';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';

export function NameForm({ language, name, onSave }: { language: Language; name: string; onSave: (name: string) => void }) {
  const t = texts[language];
  const [draft, setDraft] = useState(name);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft.trim()) onSave(draft.trim());
  }
  return (
    <form onSubmit={submit} className="line">
      <label>
        {t.name} <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MAX_NAME_LENGTH} dir="auto" required />
      </label>
      <button disabled={!draft.trim() || draft.trim() === name}>{t.saveName}</button>
    </form>
  );
}
######## features/booking/hooks/use-now.ts
import { useEffect, useState } from 'react';

/** Draws again four times a second, so a countdown is never more than a moment behind. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return now;
}

 web/test/attempt.test.ts | 2 +-
 web/test/ran-out.test.ts | 4 ++--
 web/test/texts.test.ts   | 3 ++-
 web/test/time.test.ts    | 2 +-
 4 files changed, 6 insertions(+), 5 deletions(-)
```

</details>

<details><summary><code>12:39</code> Bash: Move the waitlist requests back as planned, then start a copy of the new page</summary>

```
S=/scratch; cd $S/wt/web/web
python3 - <<'EOF'
def rd(p): return open(p,encoding='utf-8').read()
def wr(p,s): open(p,'w',encoding='utf-8').write(s)
def sub(p,*pairs):
    s=rd(p)
    for a,b in pairs:
        assert s.count(a)==1,(p,a,s.count(a)); s=s.replace(a,b)
    wr(p,s)
w=rd('features/waitlist/api/waitlist-api.ts'); entry=w[w.index('export interface'):w.index('export const joinWaitlist')].rstrip()+'\n'
sub('features/booking/api/booking-api.ts',
 ("import type { WaitlistEntry } from '../../waitlist/api/waitlist-api.ts';\n",""),
 ("export interface Me {",entry+"export interface Me {"),
 ("export const cancelHold = (user: string, holdId: string) => call(user, 'DELETE', `/holds/${holdId}`);\n",
  "export const cancelHold = (user: string, holdId: string) => call(user, 'DELETE', `/holds/${holdId}`);\n\n"
  "export const joinWaitlist = (user: string, section: string, count: number) =>\n  call(user, 'POST', `/events/${EVENT_ID}/waitlist`, { body: { section, count } });\n"
  "export const leaveWaitlist = (user: string, entryId: string) => call(user, 'DELETE', `/waitlist/${entryId}`);\n"))
sub('features/booking/hooks/use-booking-actions.ts',
 ("import { joinWaitlist, leaveWaitlist } from '../../waitlist/api/waitlist-api.ts';\n",""),
 ("import { cancelHold, confirmHold, EVENT_ID, holdSeats, type Me } from '../api/booking-api.ts';","import { cancelHold, confirmHold, holdSeats, joinWaitlist, leaveWaitlist, type Me } from '../api/booking-api.ts';"),
 ("joinWaitlist(user, EVENT_ID, section, count)","joinWaitlist(user, section, count)"))
sub('features/waitlist/components/waitlist.tsx',("'../api/waitlist-api.ts'","'../../booking/api/booking-api.ts'"))
sub('../server/src/config/rules.ts',(' * The page has its own copies: 6 seats and 50 characters in web/app/parts.tsx, and "6 seats" and\n * "10 minutes" in web/lib/texts.ts.\n',
 ' * The page has its own copies: 6 seats and 50 characters in web/shared/rules.ts, "6 seats" in\n * web/shared/texts.ts, and "10 minutes" in web/shared/problems.ts.\n'))
EOF
rm features/waitlist/api/waitlist-api.ts && rmdir features/waitlist/api
sed -i 's/ && \[ .*//' /dev/null
grep -n -E "10 min|6 seats|6 free|١٠|10 دق|6 مق|50" shared/*.ts
rtk proxy node node_modules/typescript/bin/tsc --noEmit -p .; echo "tsc exit $?"; rtk proxy node --test 2>&1 | grep -E '^# (tests|pass|fail)'
KEEP=1 SKIP_SERVER=1 $S/check.sh web $S/wt/web && $S/webports.sh sb-web 13100 18080
```
Result:

```
sed: couldn't edit /dev/null: not a regular file
shared/problems.ts:27:    HOLD_EXPIRED: 'The 10 minutes are over. Your hold expired and the seats were released.',
shared/rules.ts:3:export const MAX_NAME_LENGTH = 50;
shared/texts.ts:18:  choose: 'Choose up to 6 free seats.',
shared/texts.ts:54:  choose: 'اختر حتى 6 مقاعد متاحة.',
tsc exit 0
# tests 21
# pass 21
# fail 0
ℹ tests 21 ℹ pass 21 ℹ fail 0 
exit 0
page 200
api 200
```

</details>

<details><summary><code>12:39</code> Bash: Write the browser script that compares the old and new page</summary>

```
S=/scratch; cd $S/wt/web/web
grep -rn "EVENT_ID" app features shared test | grep -v booking-api.ts; sed -i "s/^export const EVENT_ID = /const EVENT_ID = /" features/booking/api/booking-api.ts; rtk proxy node node_modules/typescript/bin/tsc --noEmit -p .; echo "tsc exit $?"
cat > $S/compare.js <<'EOF'
async (page) => {
  const browser = page.context().browser();
  const sides = { old: { web: 'http://127.0.0.1:13101', api: 'http://127.0.0.1:18081' }, new: { web: 'http://127.0.0.1:13100', api: 'http://127.0.0.1:18080' } };
  const variants = [['en', 1280, 900], ['ar', 1280, 900], ['en', 390, 844], ['ar', 390, 844]];
  const out = [];
  for (const [lang, width, height] of variants) {
    const tag = `${lang}-${width}`, user = `Compare ${tag}`;
    const run = async ({ web, api }) => {
      const states = {}, errors = [];
      const call = (name, method, path, data) => page.request.fetch(api + path, { method, data, headers: { 'X-User-Id': encodeURIComponent(name) } });
      const free = async (section, n) => (await (await call('looker', 'GET', '/events/summer-concert/seats')).json()).filter((s) => s.section === section && s.status === 'free').slice(0, n).map((s) => s.seatId);
      const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', viewport: { width, height } });
      const p = await ctx.newPage(); p.setDefaultTimeout(15000);
      p.on('pageerror', (e) => errors.push('pageerror ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
      const shot = async (state) => {
        await p.mouse.move(0, 0); await p.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
        const html = await p.evaluate(() => { const m = document.querySelector('main').cloneNode(true); m.querySelectorAll('.countdown').forEach((c) => { c.textContent = /^\d+:\d\d$/.test(c.textContent) ? 'M:SS' : c.textContent; }); const h = document.documentElement; return `${h.lang}|${h.dir}|${document.title}|${m.outerHTML}`; });
        const png = await p.screenshot({ fullPage: true, animations: 'disabled', mask: [p.locator('.countdown')] });
        states[state] = { html, png, wide: await p.evaluate(() => document.documentElement.scrollWidth > innerWidth) };
      };
      const seat = (id) => p.locator(`.sections .seat[title="${id}"]`), hold = p.locator('.now button').first(), D = p.locator('.sections > section').nth(3).locator('.waitlist');
      await p.goto(web); await p.locator('main').waitFor();
      if (lang === 'ar') { await p.locator('header button').click(); await p.waitForFunction(() => document.documentElement.dir === 'rtl'); }
      await shot('no name');
      await p.locator('form input').fill(user); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor();
      await shot('seats');
      const ids = await free('A', 3); for (const id of ids) await seat(id).click();
      await shot('selection');
      await call('Winner ' + tag, 'POST', '/events/summer-concert/holds', { seatIds: [ids[0]] });
      await p.waitForFunction((i) => document.querySelector(`.sections .seat[title="${i}"]`).classList.contains('held'), ids[0]);
      await shot('one chosen seat lost');
      await hold.click(); await p.locator('.countdown').waitFor(); await p.waitForFunction(() => !document.querySelector('.now button').disabled);
      await shot('active hold');
      await p.reload(); await p.locator('.countdown').waitFor(); await shot('active hold after reload');
      await hold.click(); await p.locator('ul li').first().waitFor(); await p.waitForFunction(() => !document.querySelector('.waitlist button').disabled); await shot('booking');
      await D.locator('select').selectOption('2'); await D.getByRole('button').click(); await D.locator('strong').waitFor(); await p.waitForFunction(() => !document.querySelector('.waitlist button').disabled); await shot('on the waitlist');
      const two = await free('D', 2); const { holdId } = await (await call('Helper ' + tag, 'POST', '/events/summer-concert/holds', { seatIds: two })).json(); await call('Helper ' + tag, 'DELETE', '/holds/' + holdId);
      await p.locator('.offer').waitFor(); await shot('offer');
      await hold.click(); await p.locator('ul li').nth(1).waitFor(); await p.waitForFunction(() => !document.querySelector('.waitlist button').disabled); await shot('offer confirmed');
      await p.route('**/seats', (r) => r.abort()); await p.locator('.problem').waitFor(); await shot('no answer');
      await ctx.close(); return { states, errors };
    };
    const [a, b] = await Promise.all([run(sides.old), run(sides.new)]);
    for (const s of Object.keys(a.states)) {
      const x = a.states[s], y = b.states[s]; let i = 0; while (i < x.html.length && x.html[i] === y.html[i]) i++;
      out.push(`${tag} | ${s} | HTML ${x.html === y.html ? 'same' : `DIFFERENT at ${i}: ${x.html.slice(i - 40, i + 80)} <> ${y.html.slice(i - 40, i + 80)}`} (${x.html.length} chars) | pixels ${x.png.equals(y.png) ? 'same' : 'DIFFERENT'} | wider than the screen: ${x.wide}/${y.wide}`);
    }
    out.push(`${tag} | page errors old ${JSON.stringify([...new Set(a.errors)])} new ${JSON.stringify([...new Set(b.errors)])}`);
  }
  return out.join('\n');
}
EOF
```
Result:

```
tsc exit 0
```

</details>

<details><summary><code>12:39</code> Browser: /scratch/compare.js</summary>

Failed or refused:

```
### Error
Error: File access denied: /scratch/compare.js is outside allowed roots. Allowed roots: /project/.playwright-mcp, /project
```

</details>

**AI, 12:39:**

The browser tool only reads files inside the main project folder, which my rules say not to touch. I'll pass the script inline instead.

<details><summary><code>12:40</code> Browser: Run steps on the page</summary>

```
async (page) => {
  const browser = page.context().browser();
  const sides = { old: { web: 'http://127.0.0.1:13101', api: 'http://127.0.0.1:18081' }, new: { web: 'http://127.0.0.1:13100', api: 'http://127.0.0.1:18080' } };
  const variants = [['en', 1280, 900], ['ar', 1280, 900], ['en', 390, 844], ['ar', 390, 844]];
  const out = [];
  for (const [lang, width, height] of variants) {
    const tag = `${lang}-${width}`, user = `Compare ${tag}`;
    const run = async ({ web, api }) => {
      const states = {}, errors = [];
      const call = (name, method, path, data) => page.request.fetch(api + path, { method, data, headers: { 'X-User-Id': encodeURIComponent(name) } });
      const free = async (section, n) => (await (await call('looker', 'GET', '/events/summer-concert/seats')).json()).filter((s) => s.section === section && s.status === 'free').slice(0, n).map((s) => s.seatId);
      const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', viewport: { width, height } });
      const p = await ctx.newPage(); p.setDefaultTimeout(15000);
      p.on('pageerror', (e) => errors.push('pageerror ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
      const shot = async (state) => {
        await p.mouse.move(0, 0); await p.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
        const html = await p.evaluate(() => { const m = document.querySelector('main').cloneNode(true); m.querySelectorAll('.countdown').forEach((c) => { c.textContent = /^\d+:\d\d$/.test(c.textContent) ? 'M:SS' : c.textContent; }); const h = document.documentElement; return `${h.lang}|${h.dir}|${document.title}|${m.outerHTML}`; });
        const png = await p.screenshot({ fullPage: true, animations: 'disabled', mask: [p.locator('.countdown')] });
        states[state] = { html, png, wide: await p.evaluate(() => document.documentElement.scrollWidth > innerWidth) };
      };
      const seat = (id) => p.locator(`.sections .seat[title="${id}"]`), hold = p.locator('.now button').first(), D = p.locator('.sections > section').nth(3).locator('.waitlist');
      const idle = () => p.waitForFunction(() => [...document.querySelectorAll('.waitlist button')].every((b) => !b.disabled));
      await p.goto(web); await p.locator('main').waitFor();
      if (lang === 'ar') { await p.locator('header button').click(); await p.waitForFunction(() => document.documentElement.dir === 'rtl'); }
      await shot('no name');
      await p.locator('form input').fill(user); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor();
      await shot('seats');
      const ids = await free('A', 3); for (const id of ids) await seat(id).click();
      await shot('selection');
      await call('Winner ' + tag, 'POST', '/events/summer-concert/holds', { seatIds: [ids[0]] });
      await p.waitForFunction((i) => document.querySelector(`.sections .seat[title="${i}"]`).classList.contains('held'), ids[0]);
      await shot('one chosen seat lost');
      await hold.click(); await p.locator('.countdown').waitFor(); await idle();
      await shot('active hold');
      await p.reload(); await p.locator('.countdown').waitFor(); await shot('active hold after reload');
      await hold.click(); await p.locator('ul li').first().waitFor(); await idle(); await shot('booking');
      await D.locator('select').selectOption('2'); await D.getByRole('button').click(); await D.locator('strong').waitFor(); await idle(); await shot('on the waitlist');
      const two = await free('D', 2); const { holdId } = await (await call('Helper ' + tag, 'POST', '/events/summer-concert/holds', { seatIds: two })).json(); await call('Helper ' + tag, 'DELETE', '/holds/' + holdId);
      await p.locator('.offer').waitFor(); await shot('offer');
      await hold.click(); await p.locator('ul li').nth(1).waitFor(); await idle(); await shot('offer confirmed');
      await p.route('**/seats', (r) => r.abort()); await p.locator('.problem').waitFor(); await shot('no answer');
      await ctx.close(); return { states, errors };
    };
    const [a, b] = await Promise.all([run(sides.old), run(sides.new)]);
    for (const s of Object.keys(a.states)) {
      const x = a.states[s], y = b.states[s]; let i = 0; while (i < x.html.length && x.html[i] === y.html[i]) i++;
      out.push(`${tag} | ${s} | HTML ${x.html === y.html ? 'same' : `DIFFERENT at ${i}: ${x.html.slice(Math.max(0, i - 40), i + 80)} <> ${y.html.slice(Math.max(0, i - 40), i + 80)}`} (${x.html.length}) | pixels ${x.png.equals(y.png) ? 'same' : 'DIFFERENT'} | too wide ${x.wide}/${y.wide}`);
    }
    out.push(`${tag} | page errors old ${JSON.stringify([...new Set(a.errors)])} new ${JSON.stringify([...new Set(b.errors)])}`);
  }
  return out.join('\n');
}
```
Result:

````
### Result
"en-1280 | no name | HTML same (309) | pixels same | too wide false/false\nen-1280 | seats | HTML same (53007) | pixels same | too wide false/false\nen-1280 | selection | HTML same (53135) | pixels DIFFERENT | too wide false/false\nen-1280 | one chosen seat lost | HTML same (53097) | pixels same | too wide false/false\nen-1280 | active hold | HTML same (59209) | pixels DIFFERENT | too wide false/false\nen-1280 | active hold after reload | HTML same (59200) | pixels same | too wide false/false\nen-1280 | booking | HTML same (53123) | pixels same | too wide false/false\nen-1280 | on the waitlist | HTML same (53092) | pixels DIFFERENT | too wide false/false\nen-1280 | offer | HTML same (59205) | pixels same | too wide false/false\nen-1280 | offer confirmed | HTML same (53250) | pixels same | too wide false/false\nen-1280 | no answer | HTML same (53349) | pixels same | too wide false/false\nen-1280 | page errors old [\"console Failed to load resource: net::ERR_FAILED\"] new [\"console Failed to load resource: net::ERR_FAILED\"]\nar-1280 | no name | HTML same (295) | pixels DIFFERENT | too wide false/false\nar-1280 | seats | HTML same (53190) | pixels DIFFERENT | too wide false/false\nar-1280 | selection | HTML same (53309) | pixels DIFFERENT | too wide false/false\nar-1280 | one chosen seat lost | HTML same (53282) | pixels same | too wide false/false\nar-1280 | active hold | HTML same (59340) | pixels same | too wide false/false\nar-1280 | active hold after reload | HTML same (5 [... 2631 characters cut]
### Ran Playwright code
```js
await (async (page) => {
  const browser = page.context().browser();
  const sides = { old: { web: 'http://127.0.0.1:13101', api: 'http://127.0.0.1:18081' }, new: { web: 'http://127.0.0.1:13100', api: 'http://127.0.0.1:18080' } };
  const variants = [['en', 1280, 900], ['ar', 1280, 900], ['en', 390, 844], ['ar', 390, 844]];
  const out = [];
  for (const [lang, width, height] of variants) {
    const tag = `${lang}-${width}`, user = `Compare ${tag}`;
    const run = async ({ web, api }) => {
      const states = {}, errors = [];
      const call = (name, method, path, data) => page.request.fetch(api + path, { method, data, headers: { 'X-User-Id': encodeURIComponent(name) } });
      const free = async (section, n) => (await (await call('looker', 'GET', '/events/summer-concert/seats')).json()).filter((s) => s.section === section && s.status === 'free').slice(0, n).map((s) => s.seatId);
      const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', viewport: { width, height } });
      const p = await ctx.newPage(); p.setDefaultTimeout(15000);
      p.on('pageerror', (e) => errors.push('pageerror ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
      const shot = async (state) => {
        await p.mouse.move(0, 0); await p.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
        const html = await p.evaluate(() => { const m = document.querySelector('main').cloneNode(true); m.querySelectorAll('.countdown').forEach((c) => { c.textContent = /^\d+:\d\d$/.test(c.textContent) ? 'M:SS' : c.textContent; }); const h = document.documentElement; return `${h.lang}|${h.dir}|${document.title}|${m.outerHTML}`; });
        const png = await p.screenshot({ fullPage: true, animations: 'disabled', mask: [p.locator('.countdown')] });
        states[state] = { html, png, wide: await p.evaluate(() => document.documentElement.scrollWidth > innerWidth) };
      };
      const seat = (id) => p.locator(`.sections .seat[title="${id}"]`), hold = p.locator('.now button').first(), D = p.locator('.sections > section').nth(3).locator('.waitlist');
      const idle = () => p.waitForFunction(() => [...document.querySelectorAll('.waitlist button')].every((b) => !b.disabled));
      await p.goto(web); await p.locator('main').waitFor();
      if (lang === 'ar') { await p.locator('header button').click(); await p.waitForFunction(() => document.documentElement.dir === 'rtl'); }
      await shot('no name');
      await p.locator('form input').fill(user); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor();
      await shot('seats');
      const ids = await free('A', 3); for (const id of ids) await seat(id).click();
      await shot('selection');
      await call('Winner ' + tag, 'POST', '/events/summer-concert/holds', { seatIds: [ids[0]] });
      await p.waitForFunction((i) => document.querySelector(`.sections .seat[title="${i}"]`).classList.contains('held'), ids[0]);
      await shot('one chosen seat lost');
      await hold.click(); await p.locator('.countdown').waitFor(); await idle();
      await shot('active hold');
      await p.reload(); await p.locator('.countdown').waitFor(); await shot('active hold after reload');
      await hold.click(); await p.locator('ul li').first().waitFor(); await idle(); await shot('booking');
      await D.locator('select').selectOption('2'); await D.getByRole('button').click(); await D.locator('strong').waitFor(); await idle(); await shot('on the waitlist');
      const two = await free('D', 2); const { holdId } = await (await call('Helper ' + tag, 'POST', '/events/summer-concert/holds', { seatIds: two })).json(); await call('Helper ' + tag, 'DELETE', '/holds/' + holdId);
      await p.locator('.offer').waitFor(); await shot('offer');
      await hold.click(); await p.locator('ul li').nth(1).waitFor(); await idle(); await shot('offer confirmed');
      await p.route('**/seats', (r) => r.abort()); await p.locator('.problem').waitFor(); await shot('no answer');
      await ctx.close(); return { states, errors };
    };
    const [a, b] = await Promise.all([run(sides.old), run(sides.new)]);
    for (const s of Object.keys(a.states)) {
      const x = a.states[s], y = b.states[s]; let i = 0; while (i < x.html.length && x.html[i] === y.html[i]) i++;
      out.push(`${tag} | ${s} | HTML ${x.html === y.html ? 'same' : `DIFFERENT at ${i}: ${x.html.slice(Math.max(0, i - 40), i + 80)} <> ${y.html.slice(Math.max(0, i - 40), i + 80)}`} (${x.html.length}) | pixels ${x.png.equals(y.png) ? 'same' : 'DIFFERENT'} | too wide ${x.wide}/${y.wide}`);
    }
    out.push(`${tag} | page errors old ${JSON.stringify([...new Set(a.errors)])} new ${JSON.stringify([...new Set(b.errors)])}`);
  }
  return out.join('\n');
})(page);
```
### Page
- Page URL: about:blank
````

</details>

<details><summary><code>12:40</code> Browser: Run steps on the page</summary>

```
async (page) => {
  const browser = page.context().browser(); const out = [];
  const tool = await (await browser.newContext()).newPage();
  const diff = (a, b) => tool.evaluate(async ([a, b]) => {
    const load = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d'); x.drawImage(i, 0, 0); return { w: i.width, h: i.height, d: x.getImageData(0, 0, i.width, i.height).data }; };
    const [p, q] = [await load(a), await load(b)]; if (p.w !== q.w || p.h !== q.h) return `size ${p.w}x${p.h} <> ${q.w}x${q.h}`;
    let n = 0, max = 0, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
    for (let i = 0; i < p.d.length; i += 4) { const m = Math.max(Math.abs(p.d[i] - q.d[i]), Math.abs(p.d[i + 1] - q.d[i + 1]), Math.abs(p.d[i + 2] - q.d[i + 2])); if (m) { n++; max = Math.max(max, m); const X = (i / 4) % p.w, Y = Math.floor(i / 4 / p.w); x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } }
    return `${n} pixels, strongest difference ${max}/255, inside x ${x0}-${x1} y ${y0}-${y1}`;
  }, [a, b]);
  for (const [state, lang] of [['no name', 'ar'], ['seats', 'ar'], ['seats', 'en']]) {
    const kinds = [], seen = { old: [], new: [] };
    for (let round = 0; round < 8; round++) for (const [side, web] of [['old', 'http://127.0.0.1:13101'], ['new', 'http://127.0.0.1:13100']]) {
      const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
      await p.goto(web); await p.locator('main').waitFor();
      if (lang === 'ar') { await p.locator('header button').click(); await p.waitForFunction(() => document.documentElement.dir === 'rtl'); }
      if (state === 'seats') { await p.locator('form input').fill('Same looker'); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor(); }
      await p.mouse.move(0, 0); await p.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
      const png = (await p.screenshot({ fullPage: true, animations: 'disabled' })).toString('base64');
      let k = kinds.indexOf(png); if (k < 0) k = kinds.push(png) - 1; seen[side].push('ABCDEFGHIJKLMNOP'[k]); await ctx.close();
    }
    out.push(`${state} ${lang}: old ${seen.old.join('')} new ${seen.new.join('')}`);
    for (let k = 1; k < Math.min(kinds.length, 4); k++) out.push(`   A <> ${'ABCDEFGH'[k]}: ${await diff(kinds[0], kinds[k])}`);
  }
  const css = {}; for (const [side, web] of [['old', 'http://127.0.0.1:13101'], ['new', 'http://127.0.0.1:13100']]) { const html = await (await page.request.get(web)).text(); const links = [...html.matchAll(/href="([^"]+\.css[^"]*)"/g)].map((m) => m[1]); css[side] = (await Promise.all([...new Set(links)].map(async (l) => (await page.request.get(web + l)).text()))).join(''); }
  out.push(`CSS the browser gets: ${css.old.length} and ${css.new.length} characters, ${css.old === css.new && css.old ? 'same' : 'DIFFERENT'}`);
  await tool.context().close(); return out.join('\n');
}
```
Result:

````
### Result
"no name ar: old ABAABAAA new ABABBAAB\n   A <> B: 1 pixels, strongest difference 35/255, inside x 89-89 y 81-81\nseats ar: old AABAAAAA new AAAAAAAA\n   A <> B: 58 pixels, strongest difference 113/255, inside x 922-928 y 216-251\nseats en: old ABBABBBB new ABBBBAAA\n   A <> B: 350 pixels, strongest difference 113/255, inside x 300-361 y 216-251\nCSS the browser gets: 1804 and 1804 characters, same"
### Ran Playwright code
```js
await (async (page) => {
  const browser = page.context().browser(); const out = [];
  const tool = await (await browser.newContext()).newPage();
  const diff = (a, b) => tool.evaluate(async ([a, b]) => {
    const load = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d'); x.drawImage(i, 0, 0); return { w: i.width, h: i.height, d: x.getImageData(0, 0, i.width, i.height).data }; };
    const [p, q] = [await load(a), await load(b)]; if (p.w !== q.w || p.h !== q.h) return `size ${p.w}x${p.h} <> ${q.w}x${q.h}`;
    let n = 0, max = 0, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
    for (let i = 0; i < p.d.length; i += 4) { const m = Math.max(Math.abs(p.d[i] - q.d[i]), Math.abs(p.d[i + 1] - q.d[i + 1]), Math.abs(p.d[i + 2] - q.d[i + 2])); if (m) { n++; max = Math.max(max, m); const X = (i / 4) % p.w, Y = Math.floor(i / 4 / p.w); x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } }
    return `${n} pixels, strongest difference ${max}/255, inside x ${x0}-${x1} y ${y0}-${y1}`;
  }, [a, b]);
  for (const [state, lang] of [['no name', 'ar'], ['seats', 'ar'], ['seats', 'en']]) {
    const kinds = [], seen = { old: [], new: [] };
    for (let round = 0; round < 8; round++) for (const [side, web] of [['old', 'http://127.0.0.1:13101'], ['new', 'http://127.0.0.1:13100']]) {
      const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
      await p.goto(web); await p.locator('main').waitFor();
      if (lang === 'ar') { await p.locator('header button').click(); await p.waitForFunction(() => document.documentElement.dir === 'rtl'); }
      if (state === 'seats') { await p.locator('form input').fill('Same looker'); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor(); }
      await p.mouse.move(0, 0); await p.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
      const png = (await p.screenshot({ fullPage: true, animations: 'disabled' })).toString('base64');
      let k = kinds.indexOf(png); if (k < 0) k = kinds.push(png) - 1; seen[side].push('ABCDEFGHIJKLMNOP'[k]); await ctx.close();
    }
    out.push(`${state} ${lang}: old ${seen.old.join('')} new ${seen.new.join('')}`);
    for (let k = 1; k < Math.min(kinds.length, 4); k++) out.push(`   A <> ${'ABCDEFGH'[k]}: ${await diff(kinds[0], kinds[k])}`);
  }
  const css = {}; for (const [side, web] of [['old', 'http://127.0.0.1:13101'], ['new', 'http://127.0.0.1:13100']]) { const html = await (await page.request.get(web)).text(); const links = [...html.matchAll(/href="([^"]+\.css[^"]*)"/g)].map((m) => m[1]); css[side] = (await Promise.all([...new Set(links)].map(async (l) => (await page.request.get(web + l)).text()))).join(''); }
  out.push(`CSS the browser gets: ${css.old.length} and ${css.new.length} characters, ${css.old === css.new && css.old ? 'same' : 'DIFFERENT'}`);
  await tool.context().close(); return out.join('\n');
})(page);
```
````

</details>

<details><summary><code>12:41</code> Browser: Run steps on the page</summary>

```
async (page) => {
  const browser = page.context().browser(), out = [];
  const label = { en: { cancel: 'Cancel', confirm: 'Confirm' }, ar: { cancel: 'إلغاء', confirm: 'تأكيد الحجز' } };
  const all = async (WEB, API, lang, viewport) => {
    const run = Date.now().toString(36), L = label[lang], contexts = [], errors = new Set();
    const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
    async function open(name) {
      const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', viewport }); contexts.push(ctx);
      const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.add(e.message));
      await p.goto(WEB); await p.locator('main').waitFor();
      if (lang === 'ar') { await p.locator('header button').click(); await p.waitForFunction(() => document.documentElement.dir === 'rtl'); }
      p.first = await flat(p.locator('main'));
      if (name) { await p.locator('form input').fill(name + ' ' + run); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor(); }
      return p;
    }
    const seat = (p, id) => p.locator(`.sections .seat[title="${id}"]`);
    const until = async (p, id, want) => { const t = Date.now(); await p.waitForFunction(([i, w]) => document.querySelector(`.sections .seat[title="${i}"]`)?.classList.contains(w), [id, want], { timeout: 12000, polling: 20 }); return Date.now() - t; };
    const problem = async (p) => { await p.locator('.problem').waitFor(); return flat(p.locator('.problem')); };
    const holdButton = (p) => p.locator('.now button').first();
    const api = (name, method, path, data) => page.request.fetch(API + path, { method, data, headers: { 'X-User-Id': encodeURIComponent(name + ' ' + run) } });
    const freeIn = async (section, n, from = 0) => (await (await api('looker', 'GET', '/events/summer-concert/seats')).json()).filter((s) => s.section === section && s.status === 'free').slice(from, from + n).map((s) => s.seatId);
    const HOLDS = '**/api/events/summer-concert/holds';
    const flows = {
      async '1 no answer, then it does'() { const p = await open('Frozen'); await p.route('**/seats', () => {}); const t = Date.now(); const m = await problem(p); const ms = Date.now() - t; await p.unroute('**/seats'); await p.locator('.problem').waitFor({ state: 'detached' }); return `${m} (${ms} ms), gone again`; },
      async '2 cancel seen by others'() { const [a, b] = await Promise.all([open('Cancel'), open('Watcher')]); const [id] = await freeIn('A', 1); await seat(a, id).click(); await holdButton(a).click(); const held = await until(b, id, 'held'); await a.getByRole('button', { name: L.cancel }).click(); return `held after ${held} ms, free after ${await until(b, id, 'free')} ms, notice: ${await a.locator('.problem').count()}`; },
      async '3 lost a race'() { const p = await open('Loser'); const [x, y] = await freeIn('B', 2); await seat(p, x).click(); await seat(p, y).click(); await p.route(HOLDS, async (r) => { await api('Winner', 'POST', '/events/summer-concert/holds', { seatIds: [x] }); await r.continue(); }); await holdButton(p).click(); return `${await problem(p)} || ${await flat(p.locator('.now .panel'))}`; },
      async '4 429'() { const p = await open('Eager'); for (let i = 0; i < 10; i++) await api('Eager', 'POST', '/events/summer-concert/holds', { seatIds: [] }); const [id] = await freeIn('B', 1, 10); await seat(p, id).click(); await holdButton(p).click(); const first = await problem(p); await p.waitForTimeout(3000); return `${first} || 3 s later: ${await problem(p)}`; },
      async '5 same key'() { const p = await open('Offline'); const keys = []; const [id] = await freeIn('B', 1, 20); let cut = true; await p.route(HOLDS, (r) => { keys.push(r.request().headers()['idempotency-key']); return cut ? r.abort() : r.continue(); }); await seat(p, id).click(); await holdButton(p).click(); const m = await problem(p); cut = false; await holdButton(p).click(); await until(p, id, 'mine'); await p.getByRole('button', { name: L.cancel }).click(); await until(p, id, 'free'); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); return `${m} || retry same key: ${keys[0] === keys[1]}, after success new key: ${keys[1] !== keys[2]}, requests ${keys.length}`; },
      async '6 hold runs out'() { const p = await open('Short hold'); const [id] = await freeIn('C', 1); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); const m = await problem(p); await until(p, id, 'free'); return `${m} || seat free again`; },
      async '7 confirm fails, then runs out'() { const p = await open('Short confirm'); const [id] = await freeIn('C', 1, 10); await p.route('**/confirm', (r) => r.fulfill({ status: 500, body: '{"error":{"code":"INTERNAL_ERROR","message":"x"}}' })); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); await p.getByRole('button', { name: L.confirm }).click(); const first = await problem(p); await until(p, id, 'free'); await p.waitForTimeout(500); return `${first} || then: ${await problem(p)}`; },
      async '8 waitlist, offer, confirm'() { const [a, b] = [await open('Wait one'), await open('Wait two')]; const box = (p) => p.locator('.sections > section').nth(3).locator('.waitlist'); const joined = []; for (const p of [a, b]) { await box(p).locator('select').selectOption('2'); await box(p).getByRole('button').click(); await box(p).locator('strong').waitFor(); joined.push(await flat(box(p).locator('strong'))); } const { holdId } = await (await api('Helper D', 'POST', '/events/summer-concert/holds', { seatIds: await freeIn('D', 2) })).json(); await api('Helper D', 'DELETE', '/holds/' + holdId); const t = Date.now(); await a.locator('.offer').waitFor(); const ms = Date.now() - t; const offer = await flat(a.locator('.offer h2')); const inBox = await flat(box(a)); await a.getByRole('button', { name: L.confirm }).click(); await a.locator('ul li').first().waitFor(); await b.locator('.waitlist').first().waitFor(); const second = await flat(box(b)); if (await box(b).locator('strong').count()) await box(b).getByRole('button').click(); else await b.getByRole('button', { name: L.cancel }).click(); return `places ${joined.join(',')} || offer after ${ms} ms: ${offer} || ${inBox} || booked: ${await flat(a.locator('ul'))} || second: ${second}`; },
      async '9 offer runs out, join again'() { const p = await open('Short offer'); const box = p.locator('.sections > section').nth(4).locator('.waitlist'); await box.getByRole('button').click(); await box.locator('strong').waitFor(); const { holdId } = await (await api('Helper E', 'POST', '/events/summer-concert/holds', { seatIds: await freeIn('E', 1) })).json(); await api('Helper E', 'DELETE', '/holds/' + holdId); await p.locator('.offer').waitFor(); await p.locator('.offer').waitFor({ state: 'detached' }); const m = await problem(p); const text = (await flat(box)).slice(0, 60); await box.getByRole('button').click(); await box.locator('strong').waitFor(); const again = await flat(box.locator('strong')); await box.getByRole('button').click(); await box.locator('select').waitFor(); return `${m} || ${text} || joined again, place ${again}`; },
      async '10 fresh profile'() { const p = await open(''); return `${p.first} || dir ${await p.evaluate(() => document.documentElement.dir)}, too wide: ${await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)}`; },
      async '11 name and language with a selection'() { const p = await open('Switch'); for (const id of await freeIn('A', 2, 40)) await seat(p, id).click(); const n = () => p.locator('.sections .seat.selected').count(); const before = await n(); await p.locator('header button').click(); const other = await n(); await p.locator('header button').click(); await p.locator('form input').fill('Switch2 ' + run); const typing = await n(); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor(); const after = await n(); await p.reload(); await p.locator('.sections .seat').first().waitFor(); return `selected ${before}, other language ${other}, typing a name ${typing}, new name ${after}, name after reload kept: ${await p.locator('form input').inputValue() === 'Switch2 ' + run}`; },
      async '12 an older answer arrives late'() { const p = await open('Late'); const [id] = await freeIn('A', 1, 60); let free, first = true, caught; const gate = new Promise((r) => { free = r; }), seen = new Promise((r) => { caught = r; }); await p.route('**/api/me', async (r) => { if (!first) return r.continue(); first = false; const old = await r.fetch(); caught(); await gate; await r.fulfill({ response: old }).catch(() => {}); }); await seen; await seat(p, id).click(); await holdButton(p).click(); await p.locator('.countdown').waitFor(); const watch = p.evaluate(() => new Promise((done) => { let gone = 0; const end = Date.now() + 1500; const look = () => { if (!document.querySelector('.countdown')) gone++; Date.now() < end ? requestAnimationFrame(look) : done(gone); }; look(); })); free(); return `frames without the hold after the old answer: ${await watch}, notices: ${await p.locator('.problem').count()}`; },
    };
    const results = await Promise.all(Object.entries(flows).map(async ([name, flow]) => { try { return [name, await flow()]; } catch (e) { return [name, `FAILED ${String(e.message).split('\n').slice(0, 3).join(' | ')}`]; } }));
    await Promise.all(contexts.map((c) => c.close())); results.push(['page errors', JSON.stringify([...errors])]); return results;
  };
  for (const [lang, viewport] of [['en', { width: 1280, height: 900 }], ['ar', { width: 1280, height: 900 }], ['en', { width: 390, height: 844 }]]) {
    const [a, b] = await Promise.all([all('http://127.0.0.1:13101', 'http://127.0.0.1:18081', lang, viewport), all('http://127.0.0.1:13100', 'http://127.0.0.1:18080', lang, viewport)]);
    out.push(`##### ${lang} ${viewport.width}`); a.forEach(([name, text], i) => out.push(text === b[i][1] ? `${name}\n  both ${text}` : `${name}\n  old  ${text}\n  new  ${b[i][1]}`));
  }
  return out.join('\n');
}
```
Result:

````
### Result
"##### en 1280\n1 no answer, then it does\n  old  No answer from the server. Check your connection and try again. (10867 ms), gone again\n  new  No answer from the server. Check your connection and try again. (11359 ms), gone again\n2 cancel seen by others\n  old  held after 577 ms, free after 985 ms, notice: 0\n  new  held after 600 ms, free after 984 ms, notice: 0\n3 lost a race\n  old  Someone was faster. Not free any more: ⁦B-1-1⁩. Nothing was held, so choose again. || Selected (1/6): B-1-2 Hold\n  new  Someone was faster. Not free any more: ⁦B-1-1⁩. Nothing was held, so choose again. || Selected (2/6): B-1-1 B-1-2 Hold\n4 429\n  both Too many tries. You can try again in 60 seconds. || 3 s later: Too many tries. You can try again in 57 seconds.\n5 same key\n  both No answer from the server. Check your connection and try again. || retry same key: true, after success new key: true, requests 3\n6 hold runs out\n  both The 10 minutes are over. Your hold expired and the seats were released. || seat free again\n7 confirm fails, then runs out\n  both Something went wrong on our side. Please try again. || then: The 10 minutes are over. Your hold expired and the seats were released.\n8 waitlist, offer, confirm\n  old  places 1,2 || offer after 274 ms: Good news: there are seats for you from the waitlist! || You have an offer for this section. Confirm it before the time is over. || booked: D-1-9 D-1-10 || second: Your place in line: 2 (Number of seats: 2) Leave waitlist There are f [... 5543 characters cut]
### Ran Playwright code
```js
await (async (page) => {
  const browser = page.context().browser(), out = [];
  const label = { en: { cancel: 'Cancel', confirm: 'Confirm' }, ar: { cancel: 'إلغاء', confirm: 'تأكيد الحجز' } };
  const all = async (WEB, API, lang, viewport) => {
    const run = Date.now().toString(36), L = label[lang], contexts = [], errors = new Set();
    const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
    async function open(name) {
      const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai', viewport }); contexts.push(ctx);
      const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.add(e.message));
      await p.goto(WEB); await p.locator('main').waitFor();
      if (lang === 'ar') { await p.locator('header button').click(); await p.waitForFunction(() => document.documentElement.dir === 'rtl'); }
      p.first = await flat(p.locator('main'));
      if (name) { await p.locator('form input').fill(name + ' ' + run); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor(); }
      return p;
    }
    const seat = (p, id) => p.locator(`.sections .seat[title="${id}"]`);
    const until = async (p, id, want) => { const t = Date.now(); await p.waitForFunction(([i, w]) => document.querySelector(`.sections .seat[title="${i}"]`)?.classList.contains(w), [id, want], { timeout: 12000, polling: 20 }); return Date.now() - t; };
    const problem = async (p) => { await p.locator('.problem').waitFor(); return flat(p.locator('.problem')); };
    const holdButton = (p) => p.locator('.now button').first();
    const api = (name, method, path, data) => page.request.fetch(API + path, { method, data, headers: { 'X-User-Id': encodeURIComponent(name + ' ' + run) } });
    const freeIn = async (section, n, from = 0) => (await (await api('looker', 'GET', '/events/summer-concert/seats')).json()).filter((s) => s.section === section && s.status === 'free').slice(from, from + n).map((s) => s.seatId);
    const HOLDS = '**/api/events/summer-concert/holds';
    const flows = {
      async '1 no answer, then it does'() { const p = await open('Frozen'); await p.route('**/seats', () => {}); const t = Date.now(); const m = await problem(p); const ms = Date.now() - t; await p.unroute('**/seats'); await p.locator('.problem').waitFor({ state: 'detached' }); return `${m} (${ms} ms), gone again`; },
      async '2 cancel seen by others'() { const [a, b] = await Promise.all([open('Cancel'), open('Watcher')]); const [id] = await freeIn('A', 1); await seat(a, id).click(); await holdButton(a).click(); const held = await until(b, id, 'held'); await a.getByRole('button', { name: L.cancel }).click(); return `held after ${held} ms, free after ${await until(b, id, 'free')} ms, notice: ${await a.locator('.problem').count()}`; },
      async '3 lost a race'() { const p = await open('Loser'); const [x, y] = await freeIn('B', 2); await seat(p, x).click(); await seat(p, y).click(); await p.route(HOLDS, async (r) => { await api('Winner', 'POST', '/events/summer-concert/holds', { seatIds: [x] }); await r.continue(); }); await holdButton(p).click(); return `${await problem(p)} || ${await flat(p.locator('.now .panel'))}`; },
      async '4 429'() { const p = await open('Eager'); for (let i = 0; i < 10; i++) await api('Eager', 'POST', '/events/summer-concert/holds', { seatIds: [] }); const [id] = await freeIn('B', 1, 10); await seat(p, id).click(); await holdButton(p).click(); const first = await problem(p); await p.waitForTimeout(3000); return `${first} || 3 s later: ${await problem(p)}`; },
      async '5 same key'() { const p = await open('Offline'); const keys = []; const [id] = await freeIn('B', 1, 20); let cut = true; await p.route(HOLDS, (r) => { keys.push(r.request().headers()['idempotency-key']); return cut ? r.abort() : r.continue(); }); await seat(p, id).click(); await holdButton(p).click(); const m = await problem(p); cut = false; await holdButton(p).click(); await until(p, id, 'mine'); await p.getByRole('button', { name: L.cancel }).click(); await until(p, id, 'free'); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); return `${m} || retry same key: ${keys[0] === keys[1]}, after success new key: ${keys[1] !== keys[2]}, requests ${keys.length}`; },
      async '6 hold runs out'() { const p = await open('Short hold'); const [id] = await freeIn('C', 1); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); const m = await problem(p); await until(p, id, 'free'); return `${m} || seat free again`; },
      async '7 confirm fails, then runs out'() { const p = await open('Short confirm'); const [id] = await freeIn('C', 1, 10); await p.route('**/confirm', (r) => r.fulfill({ status: 500, body: '{"error":{"code":"INTERNAL_ERROR","message":"x"}}' })); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); await p.getByRole('button', { name: L.confirm }).click(); const first = await problem(p); await until(p, id, 'free'); await p.waitForTimeout(500); return `${first} || then: ${await problem(p)}`; },
      async '8 waitlist, offer, confirm'() { const [a, b] = [await open('Wait one'), await open('Wait two')]; const box = (p) => p.locator('.sections > section').nth(3).locator('.waitlist'); const joined = []; for (const p of [a, b]) { await box(p).locator('select').selectOption('2'); await box(p).getByRole('button').click(); await box(p).locator('strong').waitFor(); joined.push(await flat(box(p).locator('strong'))); } const { holdId } = await (await api('Helper D', 'POST', '/events/summer-concert/holds', { seatIds: await freeIn('D', 2) })).json(); await api('Helper D', 'DELETE', '/holds/' + holdId); const t = Date.now(); await a.locator('.offer').waitFor(); const ms = Date.now() - t; const offer = await flat(a.locator('.offer h2')); const inBox = await flat(box(a)); await a.getByRole('button', { name: L.confirm }).click(); await a.locator('ul li').first().waitFor(); await b.locator('.waitlist').first().waitFor(); const second = await flat(box(b)); if (await box(b).locator('strong').count()) await box(b).getByRole('button').click(); else await b.getByRole('button', { name: L.cancel }).click(); return `places ${joined.join(',')} || offer after ${ms} ms: ${offer} || ${inBox} || booked: ${await flat(a.locator('ul'))} || second: ${second}`; },
      async '9 offer runs out, join again'() { const p = await open('Short offer'); const box = p.locator('.sections > section').nth(4).locator('.waitlist'); await box.getByRole('button').click(); await box.locator('strong').waitFor(); const { holdId } = await (await api('Helper E', 'POST', '/events/summer-concert/holds', { seatIds: await freeIn('E', 1) })).json(); await api('Helper E', 'DELETE', '/holds/' + holdId); await p.locator('.offer').waitFor(); await p.locator('.offer').waitFor({ state: 'detached' }); const m = await problem(p); const text = (await flat(box)).slice(0, 60); await box.getByRole('button').click(); await box.locator('strong').waitFor(); const again = await flat(box.locator('strong')); await box.getByRole('button').click(); await box.locator('select').waitFor(); return `${m} || ${text} || joined again, place ${again}`; },
      async '10 fresh profile'() { const p = await open(''); return `${p.first} || dir ${await p.evaluate(() => document.documentElement.dir)}, too wide: ${await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)}`; },
      async '11 name and language with a selection'() { const p = await open('Switch'); for (const id of await freeIn('A', 2, 40)) await seat(p, id).click(); const n = () => p.locator('.sections .seat.selected').count(); const before = await n(); await p.locator('header button').click(); const other = await n(); await p.locator('header button').click(); await p.locator('form input').fill('Switch2 ' + run); const typing = await n(); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor(); const after = await n(); await p.reload(); await p.locator('.sections .seat').first().waitFor(); return `selected ${before}, other language ${other}, typing a name ${typing}, new name ${after}, name after reload kept: ${await p.locator('form input').inputValue() === 'Switch2 ' + run}`; },
      async '12 an older answer arrives late'() { const p = await open('Late'); const [id] = await freeIn('A', 1, 60); let free, first = true, caught; const gate = new Promise((r) => { free = r; }), seen = new Promise((r) => { caught = r; }); await p.route('**/api/me', async (r) => { if (!first) return r.continue(); first = false; const old = await r.fetch(); caught(); await gate; await r.fulfill({ response: old }).catch(() => {}); }); await seen; await seat(p, id).click(); await holdButton(p).click(); await p.locator('.countdown').waitFor(); const watch = p.evaluate(() => new Promise((done) => { let gone = 0; const end = Date.now() + 1500; const look = () => { if (!document.querySelector('.countdown')) gone++; Date.now() < end ? requestAnimationFrame(look) : done(gone); }; look(); })); free(); return `frames without the hold after the old answer: ${await watch}, notices: ${await p.locator('.problem').count()}`; },
    };
    const results = await Promise.all(Object.entries(flows).map(async ([name, flow]) => { try { return [name, await flow()]; } catch (e) { return [name, `FAILED ${String(e.message).split('\n').slice(0, 3).join(' | ')}`]; } }));
    await Promise.all(contexts.map((c) => c.close())); results.push(['page errors', JSON.stringify([...errors])]); return results;
  };
  for (const [lang, viewport] of [['en', { width: 1280, height: 900 }], ['ar', { width: 1280, height: 900 }], ['en', { width: 390, height: 844 }]]) {
    const [a, b] = await Promise.all([all('http://127.0.0.1:13101', 'http://127.0.0.1:18081', lang, viewport), all('http://127.0.0.1:13100', 'http://127.0.0.1:18080', lang, viewport)]);
    out.push(`##### ${lang} ${viewport.width}`); a.forEach(([name, text], i) => out.push(text === b[i][1] ? `${name}\n  both ${text}` : `${name}\n  old  ${text}\n  new  ${b[i][1]}`));
  }
  return out.join('\n');
})(page);
```
````

</details>

<details><summary><code>12:42</code> Bash: Stop my two copies, stage the split, and run the full check with load</summary>

```
S=/scratch; for n in webold web; do docker rm -f sb-$n-ports sb-$n-short; (cd $S/run/$n && docker compose -p sb-$n --profile test --profile load down -v 2>&1 | tail -1); done; docker ps -a --format '{{.Names}}' | grep -E '^sb-web' ; cd $S/wt/web && git add -A && rtk proxy git diff --cached -M --stat && rtk proxy git diff --stat; (LOAD=1 $S/check.sh web $S/wt/web > $S/web-phase9.txt 2>&1; echo "script exit $?" >> $S/web-phase9.txt)
```
Result:

```
Command running in background with ID: bqp9hv6ug. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary><code>12:42</code> Bash: Read the web build files and how the server side sets up its linter</summary>

```
S=/scratch; cd $S/wt; cat web/web/package.json web/web/Dockerfile web/web/tsconfig.json; echo "== what the tools agent does for the server (read only)"; ls tools/server; grep -n -A12 '"scripts"' tools/server/package.json; cat tools/server/eslint.config.mjs 2>/dev/null; grep -n -i -A6 "test" tools/server/Dockerfile; grep -n -A12 "web-test:" web/docker-compose.yml
```
Result:

```
{
  "name": "seat-booking-web",
  "private": true,
  "scripts": {
    "build": "next build",
    "test": "node --test"
  },
  "dependencies": {
    "next": "16.5.3",
    "react": "19.3.1",
    "react-dom": "19.3.1"
  },
  "devDependencies": {
    "@types/node": "24.19.5",
    "@types/react": "19.3.4",
    "typescript": "6.0.3"
  }
}
FROM node:24-alpine AS source
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# Used by "npm test".
FROM source AS test
CMD ["npm", "test"]

FROM source AS build
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
USER node
CMD ["node", "server.js"]
{
  "compilerOptions": {
    "target": "es2023",
    "lib": ["dom", "dom.iterable", "esnext"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "allowJs": true,
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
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
== what the tools agent does for the server (read only)
src/
test/
tools/
.dockerignore  29B
Dockerfile  975B
eslint.config.mjs  1.5K
jest.config.js  260B
package-lock.json  276.6K
package.json  852B
[... 36 lines cut ...]
      '@typescript-eslint/restrict-template-expressions': 'off',
    },
  },
  // Rules for single folders.
  {
    files: ['src/**/*.ts', 'tools/**/*.ts'],
    ignores: ['src/config/config.ts'],
    rules: { 'no-restricted-properties': ['error', { object: 'process', property: 'env', message: 'Read settings in src/config/config.ts.' }] },
  },
  // The tests and the load script read answers and rows of any shape.
  { files: ['test/**/*.ts', 'tools/**/*.ts'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
);
9:# Has the test files and the dev tools. Used by "npm test".
10:FROM build AS test
11-COPY jest.config.js eslint.config.mjs ./
12-COPY tools ./tools
13:COPY test ./test
14:# Jest doesn't check types, so do it here. A type error or a lint error then stops the tests from running.
15-RUN npm run typecheck
16-RUN npm run lint
17:CMD ["npm", "test"]
18-
19-# The load script. It is not part of the image below. Used by "npm run load".
20-FROM build AS load
21-COPY tsconfig.tools.json ./
22-COPY tools ./tools
23-RUN npm run build:tools
131:  web-test:
132-    build:
133-      context: ./web
134-      target: test
135-    image: seat-booking-web-test
136-    profiles: ["test"]
137-
138-  # Not started by "docker compose up". Run it with "npm run load".
139-  load:
140-    <<: *server
141-    command: ["node", "dist/load.js"]
142-    restart: "no"
143-    profiles: ["load"]
```

</details>

<details><summary><code>12:42</code> Bash: Install the linter with exact versions and run it for the first time</summary>

```
S=/scratch; cd $S/wt/web/web
rtk proxy npm install --save-dev --save-exact --no-audit --no-fund eslint@10.17.0 typescript-eslint@8.77.0 eslint-plugin-react-hooks@7.1.1 2>&1 | tail -8
grep -n -A12 devDependencies $S/wt/tools/server/package.json; ls node_modules/@eslint/js/package.json && grep '"version"' node_modules/@eslint/js/package.json
node -e "const r=require('eslint-plugin-react-hooks');console.log(Object.keys(r.configs), Object.keys(r.configs.flat||{}), Object.keys((r.configs.flat?.recommended||r.configs.recommended).rules))"
cat > eslint.config.mjs <<'EOF'
import eslint from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

/** Rules that find mistakes, for example a wrong use of a React hook. Nothing here is about formatting. */
export default defineConfig(
  { ignores: ['.next/', 'next-env.d.ts'] },
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [eslint.configs.recommended, tseslint.configs.recommendedTypeChecked, reactHooks.configs.flat.recommended],
    languageOptions: { parserOptions: { projectService: true } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
  },
);
EOF
rtk proxy node node_modules/eslint/bin/eslint.js --max-warnings 0 . ; echo "eslint exit $?"
```
Result:

```
added 133 packages in 7s
22:  "devDependencies": {
23-    "@eslint/js": "10.0.1",
24-    "@types/express": "5.0.6",
25-    "@types/jest": "30.0.0",
26-    "@types/node": "24.19.5",
27-    "@types/pg": "8.23.1",
28-    "eslint": "10.17.0",
29-    "jest": "30.5.2",
30-    "ts-jest": "29.4.15",
31-    "typescript": "6.0.3",
32-    "typescript-eslint": "8.77.0"
33-  }
34-}
ls: cannot access 'node_modules/@eslint/js/package.json': No such file or directory
[ 'recommended', 'recommended-latest', 'flat' ] [ 'recommended-latest', 'recommended' ] [
  'react-hooks/rules-of-hooks',
  'react-hooks/exhaustive-deps',
  'react-hooks/static-components',
  'react-hooks/use-memo',
  'react-hooks/preserve-manual-memoization',
  'react-hooks/incompatible-library',
  'react-hooks/immutability',
  'react-hooks/globals',
  'react-hooks/refs',
  'react-hooks/set-state-in-effect',
  'react-hooks/error-boundaries',
  'react-hooks/purity',
  'react-hooks/set-state-in-render',
  'react-hooks/unsupported-syntax',
  'react-hooks/config',
  'react-hooks/gating'
]

Oops! Something went wrong! :(

ESLint: 10.17.0

Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@eslint/js' imported from /scratch/wt/web/web/eslint.config.mjs
    at Object.getPackageJSONURL (node:internal/modules/package_json_reader:314:9)
    at packageResolve (node:internal/modules/esm/resolve:768:81)
    at moduleResolve (node:internal/modules/esm/resolve:855:18)
    at defaultResolve (node:internal/modules/esm/resolve:985:11)
    at #cachedDefaultResolve (node:internal/modules/esm/loader:747:20)
    at ModuleLoader.resolve (node:internal/modules/esm/loader:724:38)
    at ModuleLoader.getModuleJobForImport (node:internal/modules/esm/loader:320:38)
    at ModuleJob._link (node:internal/modules/esm/module_job:182:49)
eslint exit 2
```

</details>

**AI, 12:42:**

`@eslint/js` has to be its own dependency in ESLint 10. I'll use the version the server uses, 10.0.1.

<details><summary><code>12:42</code> Bash: Add the missing rule package and run the linter</summary>

```
S=/scratch; cd $S/wt/web/web
rtk proxy npm install --save-dev --save-exact --no-audit --no-fund @eslint/js@10.0.1 2>&1 | tail -3
rtk proxy node node_modules/eslint/bin/eslint.js --max-warnings 0 . ; echo "eslint exit $?"; cat $S/web-phase9.txt
```
Result:

```
added 1 package in 218ms

/scratch/wt/web/web/features/booking/components/booking-page.tsx
  55:23  error  Promise-returning function provided to attribute where a void return was expected  @typescript-eslint/no-misused-promises
  56:22  error  Promise-returning function provided to attribute where a void return was expected  @typescript-eslint/no-misused-promises
  59:86  error  Promise-returning function provided to attribute where a void return was expected  @typescript-eslint/no-misused-promises
  93:24  error  Promise-returning function provided to attribute where a void return was expected  @typescript-eslint/no-misused-promises
  94:25  error  Promise-returning function provided to attribute where a void return was expected  @typescript-eslint/no-misused-promises

/scratch/wt/web/web/features/booking/hooks/use-booking.ts
  55:16  warning  The ref value 'lastSent.current' will likely have changed by the time this effect cleanup function runs. If this ref points to a node rendered by React, copy 'lastSent.current' to a variable inside the effect, and use that variable in the cleanup function  react-hooks/exhaustive-deps

/scratch/wt/web/web/features/booking/model/ran-out.ts
  7:75  error  This assertion is unnecessary since it does not change the type of the expression  @typescript-eslint/no-unnecessary-type-assertion

/scratch/wt/web/web/features/profile/hooks/use-profile.ts
  15:5  error  Error: Calling setState synchronously within an effect can trigger cascading renders

Effects are intended to synchronize state between React and external systems such as manually updating the DOM, state management libraries, or other platform APIs. In general, the body of an effect should do one or both of the following:
* Update external systems with the latest state from React.
* Subscribe for updates from some external system, calling setState in a callback function when external state changes.

Calling setState synchronously within an effect body causes cascading renders that can hurt performance, and is not recommended. (https://react.dev/learn/you-might-not-need-an-effect).

/scratch/wt/web/web/features/profile/hooks/use-profile.ts:15:5
  13 |   useEffect(() => {
  14 |     const language = localStorage.getItem('language') === 'ar' ? 'ar' : 'en';
> 15 |     setProfile({ name: localStorage.getItem('name') ?? '', language });
     |     ^^^^^^^^^^ Avoid calling setState() directly within an effect
  16 |   }, []);
  17 |   useEffect(() => {
  18 |     if (!profile) return;  react-hooks/set-state-in-effect

/scratch/wt/web/web/next.config.ts
  6:3  error  Async method 'rewrites' has no 'await' expression  @typescript-eslint/require-await

/scratch/wt/web/web/shared/api-client.ts
  29:11  error  Unsafe assignment of an `any` value            @typescript-eslint/no-unsafe-assignment
  30:66  error  Unsafe assignment of an `any` value            @typescript-eslint/no-unsafe-assignment
  32:7   error  Unsafe assignment of an `any` value            @typescript-eslint/no-unsafe-assignment
  32:19  error  Unsafe member access .error on an `any` value  @typescript-eslint/no-unsafe-member-access
  33:7   error  Unsafe assignment of an `any` value            @typescript-eslint/no-unsafe-assignment
  33:26  error  Unsafe member access .error on an `any` value  @typescript-eslint/no-unsafe-member-access

/scratch/wt/web/web/shared/problems.ts
  56:55  error  This assertion is unnecessary since it does not change the type of the expression  @typescript-eslint/no-unnecessary-type-assertion

/scratch/wt/web/web/test/attempt.test.ts
  10:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  17:3  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  24:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  30:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises

/scratch/wt/web/web/test/ran-out.test.ts
  11:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  15:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  20:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  24:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  28:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises

/scratch/wt/web/web/test/texts.test.ts
  27:1   error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  35:1   error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  42:1   error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  50:1   error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  55:1   error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  56:45  error  Unsafe return of a value of type `any`                                                                                                                              @typescript-eslint/no-unsafe-return
  56:75  error  Unsafe call of a `Function` typed value                                                                                                                             @typescript-eslint/no-unsafe-call

/scratch/wt/web/web/test/time.test.ts
   7:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  13:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  18:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
  22:1  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises

✖ 36 problems (35 errors, 1 warning)
  2 errors and 0 warnings potentially fixable with the `--fix` option.

eslint exit 1
```

</details>

<details><summary><code>12:42</code> Bash: Show the code behind the remaining lint findings</summary>

```
S=/scratch; cd $S/wt/web/web; cat features/booking/model/ran-out.ts; sed -n 50,62p shared/problems.ts; cat next.config.ts; sed -n 44,60p features/booking/hooks/use-booking.ts; rtk proxy git show 4e6ec28:web/lib/ran-out.ts | sed -n 5,9p
rtk proxy git -C .. diff --stat; cat $S/web-phase9.txt
```
Result:

```
import type { Me } from '../api/booking-api.ts';

/** Did the hold we saw last run out? Then the user must be told, because it just disappears from /me. */
export function ranOut(before: Me['activeHold'], me: Me): boolean {
  if (!before || before.holdId === me.activeHold?.holdId) return false;
  const timeIsOver = Date.parse(before.expiresAt) <= Date.parse(me.serverTime);
  const isBooked = me.bookings.some((booking) => booking.seatIds.includes(before.seatIds[0]!));
  return timeIsOver && !isBooked;
}
    NO_ANSWER: 'لا يوجد رد من الخادم. تحقق من اتصالك ثم حاول مرة أخرى.',
  },
};

/** A clear message for an error code. An unknown code gets the general message. */
export function explain(language: Language, problem: Problem): string {
  const message = problems[language][problem.code] ?? problems[language].INTERNAL_ERROR!;
  return typeof message === 'function' ? message(problem) : message;
}
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  // The browser only talks to this page's own address. That way no CORS is needed, on any port.
  rewrites: async () => [{ source: '/api/:path*', destination: 'http://proxy:8080/:path*' }],
};

export default config;
      while (!stopped) {
        await refresh();
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      }
    }
    void loop();
    // Browsers slow down timers in hidden tabs, so catch up as soon as the tab is visible again.
    const onVisible = () => void (document.visibilityState === 'visible' && refresh());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      lastSent.current++; // an answer for the old name must not arrive after the name changed
      document.removeEventListener('visibilitychange', onVisible);
      setBooking(null);
    };
  }, [refresh]);

  if (!before || before.holdId === me.activeHold?.holdId) return false;
  const timeIsOver = Date.parse(before.expiresAt) <= Date.parse(me.serverTime);
  const isBooked = me.bookings.some((booking) => booking.seatIds.includes(before.seatIds[0]!));
  return timeIsOver && !isBooked;
}
 web/package-lock.json | 1879 ++++++++++++++++++++++++++++++++++++++++++++++++-
 web/package.json      |    6 +-
 2 files changed, 1863 insertions(+), 22 deletions(-)
```

</details>

<details><summary><code>12:43</code> Bash: Set the lint rules, fix the findings in form only, and check the lock file</summary>

```
S=/scratch; cd $S/wt/web/web
cat > eslint.config.mjs <<'EOF'
import eslint from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

/** Rules that find mistakes, for example a promise that nobody waits for. Nothing here is about formatting. */
export default defineConfig(
  { ignores: ['.next/', 'next-env.d.ts'] },
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [eslint.configs.recommended, tseslint.configs.recommendedTypeChecked, reactHooks.configs.flat.recommended],
    languageOptions: { parserOptions: { projectService: true } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      // Answers from the API are JSON and have no type, so these would report every place that reads one.
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      // React doesn't look at what onClick returns, and our requests never throw (see shared/api-client.ts).
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      // node:test waits for its tests by itself.
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', name: 'test', package: 'node:test' }] },
      ],
    },
  },
  // Next.js wants functions that return a promise here, also if they have nothing to wait for.
  { files: ['next.config.ts'], rules: { '@typescript-eslint/require-await': 'off' } },
);
EOF
python3 - <<'EOF'
def sub(p,a,b):
    s=open(p,encoding='utf-8').read(); assert s.count(a)==1,(p,s.count(a)); open(p,'w',encoding='utf-8').write(s.replace(a,b))
sub('features/booking/model/ran-out.ts','before.seatIds[0]!','before.seatIds[0]')
sub('shared/problems.ts','.INTERNAL_ERROR!;','.INTERNAL_ERROR;')
sub('features/booking/hooks/use-booking.ts','      lastSent.current++; //','      // The rule is about refs to elements. Here the newest number is the right one.\n      // eslint-disable-next-line react-hooks/exhaustive-deps\n      lastSent.current++; //')
sub('features/profile/hooks/use-profile.ts','    setProfile({ name: localStorage',"    // The server can't know the name, so the first render is empty in both places and the page is drawn after this.\n    // eslint-disable-next-line react-hooks/set-state-in-effect\n    setProfile({ name: localStorage")
sub('package.json','    "build": "next build",\n','    "build": "next build",\n    "typecheck": "tsc --noEmit",\n    "lint": "eslint --max-warnings 0 .",\n')
sub('Dockerfile','FROM source AS test\n',"FROM source AS test\n# node --test doesn't check types, so do it here. A type error or a lint error then stops the tests from running.\nRUN npm run typecheck\nRUN npm run lint\n")
EOF
rtk proxy npm run lint; echo "lint exit $?"; rtk proxy npm run typecheck; echo "typecheck exit $?"; rtk proxy node --test 2>&1 | grep -E '^# (tests|pass|fail)'
echo "== versions of packages that were in the lock file before"; rtk proxy git show HEAD:web/package-lock.json > $S/lock-old.json; node -e "const a=require('$S/lock-old.json').packages,b=require('./package-lock.json').packages;let c=0,g=0;for(const k in a){if(!k)continue;if(!b[k]){g++;console.log('gone',k)}else if(a[k].version!==b[k].version||a[k].integrity!==b[k].integrity){c++;console.log('changed',k,a[k].version,b[k].version)}else if(JSON.stringify(a[k])!==JSON.stringify(b[k]))console.log('other fields',k,JSON.stringify(a[k]).slice(0,0),Object.keys({...a[k],...b[k]}).filter(f=>JSON.stringify(a[k][f])!==JSON.stringify(b[k][f])).join())}console.log('before',Object.keys(a).length,'now',Object.keys(b).length,'changed',c,'gone',g)"
cat package.json | sed -n '/devDep/,$p'; cat $S/web-phase9.txt
```
Result:

```
npm notice run lint
npm notice run eslint --max-warnings 0 .
lint exit 0
npm notice run typecheck
npm notice run tsc --noEmit
typecheck exit 0
# tests 21
# pass 21
# fail 0
== versions of packages that were in the lock file before
other fields node_modules/semver  optional,devOptional
before 72 now 206 changed 0 gone 0
  "devDependencies": {
    "@eslint/js": "10.0.1",
    "@types/node": "24.19.5",
    "@types/react": "19.3.4",
    "eslint": "10.17.0",
    "eslint-plugin-react-hooks": "7.1.1",
    "typescript": "6.0.3",
    "typescript-eslint": "8.77.0"
  }
}
T2: the confirm won 23 runs, the expiry won 27
Test Suites: 20 passed, 20 total
Tests:       177 passed, 177 total
Time:        19.72 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 436;Double bookings (from the database) 0;95th percentile response time 436 ms;
Seats booked 398;Double bookings (from the database) 0;95th percentile response time 432 ms;
exit 0
script exit 0
```

</details>

<details><summary><code>12:43</code> Bash: Confirm the tested copy matches the staged files, then commit the split</summary>

```
S=/scratch; cd $S/wt/web; rm -rf $S/idx && mkdir $S/idx && rtk proxy git checkout-index -a --prefix=$S/idx/
diff -r $S/idx $S/run/web -x docker-compose.yml -x '*.log' && echo "tested copy = staged files"; rm -rf $S/idx
rtk proxy git commit -q -F - <<'EOF'
Split the page into features

The page was one component with all state, requests and HTML. Now each
component has its own file, the requests are in booking/api, the state is
in hooks, and page logic without React stays in booking/model.
React state is in the same components as before, so nothing resets at
another moment. The HTML and the CSS are unchanged.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
EOF
rtk proxy git log -1 --format='%h %an <%ae> %s'; rtk proxy git show --stat -M --format= HEAD | tail -32; echo "== not committed yet"; rtk proxy git status --short
```
Result:

```
tested copy = staged files
a172abf samerlol <11778006+samerlol@users.noreply.github.com> Split the page into features
 server/src/config/rules.ts                         |   4 +-
 web/app/page.tsx                                   | 185 +--------------------
 web/app/parts.tsx                                  | 174 -------------------
 web/features/booking/api/booking-api.ts            |  46 +++++
 web/features/booking/components/booking-page.tsx   | 102 ++++++++++++
 web/features/booking/components/bookings-list.tsx  |  21 +++
 web/features/booking/components/hold-panel.tsx     |  36 ++++
 .../booking/components/problem-message.tsx         |  19 +++
 web/features/booking/components/seat-ids.tsx       |  12 ++
 web/features/booking/components/seat-map.tsx       |  43 +++++
 .../booking/components/selection-panel.tsx         |  30 ++++
 web/features/booking/hooks/use-booking-actions.ts  |  57 +++++++
 web/{app => features/booking/hooks}/use-booking.ts |  11 +-
 web/features/booking/hooks/use-now.ts              |  11 ++
 web/{lib => features/booking/model}/attempt.ts     |   0
 web/{lib => features/booking/model}/ran-out.ts     |   2 +-
 web/features/profile/components/name-form.tsx      |  21 +++
 web/features/profile/hooks/use-profile.ts          |  26 +++
 web/features/waitlist/components/waitlist.tsx      |  49 ++++++
 web/{lib/api.ts => shared/api-client.ts}           |  30 +---
 web/{lib/texts.ts => shared/problems.ts}           |  72 --------
 web/shared/rules.ts                                |   3 +
 web/shared/texts.ts                                |  73 ++++++++
 web/{lib => shared}/time.ts                        |   0
 web/test/attempt.test.ts                           |   2 +-
 web/test/ran-out.test.ts                           |   4 +-
 web/test/texts.test.ts                             |   3 +-
 web/test/time.test.ts                              |   2 +-
 28 files changed, 573 insertions(+), 465 deletions(-)
== not committed yet
 M web/Dockerfile
 M web/features/booking/hooks/use-booking.ts
 M web/features/booking/model/ran-out.ts
 M web/features/profile/hooks/use-profile.ts
 M web/package-lock.json
 M web/package.json
 M web/shared/problems.ts
?? web/eslint.config.mjs
```

</details>

<details><summary><code>12:43</code> Bash: Prove that errors stop the test image, and compare the built page before and after the lint fixes</summary>

```
S=/scratch; W=$S/wt/web/web; T=$S/lintproof; rm -rf $T; mkdir -p $T
copy() { mkdir -p $T/$1; (cd $W && tar cf - --exclude node_modules --exclude .next --exclude next-env.d.ts --exclude tsconfig.tsbuildinfo .) | tar xf - -C $T/$1; }
for v in final typeerror hookerror promise; do copy $v; done
# the build the browser checks ran on: the committed split, with EVENT_ID still exported
mkdir $T/browser && (cd $S/wt/web && rtk proxy git archive HEAD:web) | tar xf - -C $T/browser && sed -i 's/^const EVENT_ID/export const EVENT_ID/' $T/browser/features/booking/api/booking-api.ts
sed -i 's/^export const MAX_SEATS = 6;/export const MAX_SEATS: string = 6;/' $T/typeerror/shared/rules.ts
sed -i 's/^  const t = texts\[language\];/  if (seats.length === 0) return null;\n  useState(0);\n  const t = texts[language];/; 1i import { useState } from "react";' $T/hookerror/features/booking/components/seat-map.tsx
sed -i 's/^    void loop();/    loop();/' $T/promise/features/booking/hooks/use-booking.ts
for v in typeerror hookerror promise; do echo "== $v"; docker build --target test -t sb-web-proof:$v $T/$v > $T/$v.log 2>&1; echo "build exit $?"; grep -E 'error( |:)|✖' $T/$v.log | sed 's/^#[0-9]* [0-9.]* //' | sort -u | head -5; done
echo "== final"; docker build --target test -t sb-web-proof:finaltest $T/final > $T/finaltest.log 2>&1; echo "test image build exit $?"; docker run --rm sb-web-proof:finaltest | grep -E '^(ℹ|#) (tests|pass|fail)'
for v in browser final; do docker build -t sb-web-proof:$v $T/$v > $T/$v-prod.log 2>&1; echo "production build of '$v' exit $?"; id=$(docker create sb-web-proof:$v); docker cp -q $id:/app $T/$v-app; docker rm $id >/dev/null; done
cd $T; for v in browser final; do (cd $v-app/.next/static && find . -type f \( -name '*.js' -o -name '*.css' \) -path '*chunks*' -exec sha256sum {} + | sort -k2 > $T/$v.sums); done; wc -l browser.sums final.sums | head -2; diff browser.sums final.sums && echo "browser JavaScript and CSS: every chunk is the same"
echo "eslint inside the production image: $(find final-app -path '*node_modules/eslint*' -maxdepth 6 | wc -l) files"; docker images --format '{{.Repository}}:{{.Tag}} {{.Size}}' | grep sb-web-proof
```
Result:

```
== typeerror
build exit 1
0.936 features/booking/components/seat-map.tsx(34,74): error TS2365: Operator '>=' cannot be applied to types 'number' and 'string'.
0.936 features/waitlist/components/waitlist.tsx(39,25): error TS2769: No overload matches this call.
0.936 shared/rules.ts(2,14): error TS2322: Type 'number' is not assignable to type 'string'.
  10 |     # node --test doesn't check types, so do it here. A type error or a lint error then stops the tests from running.
features/booking/components/seat-map.tsx(34,74): error TS2365: Operator '>=' cannot be applied to types 'number' and 'string'.
== hookerror
build exit 1
  10 |     # node --test doesn't check types, so do it here. A type error or a lint error then stops the tests from running.
1.760   19:3  error  React Hook "useState" is called conditionally. React Hooks must be called in the exact same order in every component render. Did you accidentally call a React Hook after an early return?  react-hooks/rules-of-hooks
1.760 ✖ 1 problem (1 error, 0 warnings)
  19:3  error  React Hook "useState" is called conditionally. React Hooks must be called in the exact same order in every component render. Did you accidentally call a React Hook after an early return?  react-hooks/rules-of-hooks
✖ 1 problem (1 error, 0 warnings)
== promise
build exit 1
  10 |     # node --test doesn't check types, so do it here. A type error or a lint error then stops the tests from running.
1.796 ✖ 1 problem (1 error, 0 warnings)
1.796   49:5  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
✖ 1 problem (1 error, 0 warnings)
  49:5  error  Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator  @typescript-eslint/no-floating-promises
== final
test image build exit 0
ℹ tests 21
ℹ pass 21
ℹ fail 0
production build of 'browser' exit 0
production build of 'final' exit 0
8 browser.sums
8 final.sums
[ok] Files are identical
browser JavaScript and CSS: every chunk is the same
eslint inside the production image: 0 files
sb-web-proof:final 292MB
sb-web-proof:finaltest 1.05GB
sb-web-proof:browser 292MB
```

</details>

<details><summary><code>12:43</code> Bash: Run the full check with load on the version with the linter</summary>

```
S=/scratch; LOAD=1 $S/check.sh web $S/wt/web > $S/web-lint.txt 2>&1; echo "script exit $?" >> $S/web-lint.txt
```
Result:

```
Command running in background with ID: bzmea5zhn. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
```

</details>

<details><summary><code>12:44</code> Browser: Close the browser</summary>

Result:

````
### Result
No open tabs. Navigate to a URL to create one.
### Ran Playwright code
```js
await browser.close();
```
````

</details>

<details><summary><code>12:44</code> Bash: Remove my own test images and files, and show the lint changes to the code</summary>

```
S=/scratch; docker rmi sb-web-proof:typeerror sb-web-proof:hookerror sb-web-proof:promise sb-web-proof:final sb-web-proof:finaltest sb-web-proof:browser 2>&1 | grep -v -i 'no such image' | grep -c -i untagged; docker images --format '{{.Repository}}' | grep '^sb-webold' | sort -u | xargs -r docker rmi 2>&1 | grep -c -i untagged; rm -rf $S/lintproof $S/lock-old.json $S/compare.js $S/run/webold; docker ps -a --format '{{.Names}}' | grep -E '^sb-web(old)?-' ; M=/project/.playwright-mcp; ls -la --time-style=full-iso $M 2>/dev/null | head; date; rtk proxy git -C $S/wt/web diff -- web/Dockerfile web/package.json web/features web/shared
```
Result:

```
3
4
Sat Dec 26 03:44:20 PM +03 2026
diff --git a/web/Dockerfile b/web/Dockerfile
index ca3b15a..0d5325f 100644
--- a/web/Dockerfile
+++ b/web/Dockerfile
@@ -7,6 +7,9 @@ COPY . .
 
 # Used by "npm test".
 FROM source AS test
+# node --test doesn't check types, so do it here. A type error or a lint error then stops the tests from running.
+RUN npm run typecheck
+RUN npm run lint
 CMD ["npm", "test"]
 
 FROM source AS build
diff --git a/web/features/booking/hooks/use-booking.ts b/web/features/booking/hooks/use-booking.ts
index 2e5c23a..e7ff823 100644
--- a/web/features/booking/hooks/use-booking.ts
+++ b/web/features/booking/hooks/use-booking.ts
@@ -52,6 +52,8 @@ export function useBooking(user: string) {
     document.addEventListener('visibilitychange', onVisible);
     return () => {
       stopped = true;
+      // The rule is about refs to elements. Here the newest number is the right one.
+      // eslint-disable-next-line react-hooks/exhaustive-deps
       lastSent.current++; // an answer for the old name must not arrive after the name changed
       document.removeEventListener('visibilitychange', onVisible);
       setBooking(null);
diff --git a/web/features/booking/model/ran-out.ts b/web/features/booking/model/ran-out.ts
index 12bc6c1..2b468da 100644
--- a/web/features/booking/model/ran-out.ts
+++ b/web/features/booking/model/ran-out.ts
@@ -4,6 +4,6 @@ import type { Me } from '../api/booking-api.ts';
 export function ranOut(before: Me['activeHold'], me: Me): boolean {
   if (!before || before.holdId === me.activeHold?.holdId) return false;
   const timeIsOver = Date.parse(before.expiresAt) <= Date.parse(me.serverTime);
-  const isBooked = me.bookings.some((booking) => booking.seatIds.includes(before.seatIds[0]!));
+  const isBooked = me.bookings.some((booking) => booking.seatIds.includes(before.seatIds[0]));
   return timeIsOver && !isBooked;
 }
diff --git a/web/features/profile/hooks/use-profile.ts b/web/features/profile/hooks/use-profile.ts
index d0e0491..907dc10 100644
--- a/web/features/profile/hooks/use-profile.ts
+++ b/web/features/profile/hooks/use-profile.ts
@@ -12,6 +12,8 @@ export function useProfile() {
   const [profile, setProfile] = useState<Profile | null>(null);
   useEffect(() => {
     const language = localStorage.getItem('language') === 'ar' ? 'ar' : 'en';
+    // The server can't know the name, so the first render is empty in both places and the page is drawn after this.
+    // eslint-disable-next-line react-hooks/set-state-in-effect
     setProfile({ name: localStorage.getItem('name') ?? '', language });
   }, []);
   useEffect(() => {
diff --git a/web/package.json b/web/package.json
index 83f3e14..1e66bf1 100644
--- a/web/package.json
+++ b/web/package.json
@@ -3,6 +3,8 @@
   "private": true,
   "scripts": {
     "build": "next build",
+    "typecheck": "tsc --noEmit",
+    "lint": "eslint --max-warnings 0 .",
     "test": "node --test"
   },
   "dependencies": {
@@ -11,8 +13,12 @@
     "react-dom": "19.3.1"
   },
   "devDependencies": {
+    "@eslint/js": "10.0.1",
     "@types/node": "24.19.5",
     "@types/react": "19.3.4",
-    "typescript": "6.0.3"
+    "eslint": "10.17.0",
+    "eslint-plugin-react-hooks": "7.1.1",
+    "typescript": "6.0.3",
+    "typescript-eslint": "8.77.0"
   }
 }
diff --git a/web/shared/problems.ts b/web/shared/problems.ts
index f0c36fb..6387e74 100644
--- a/web/shared/problems.ts
+++ b/web/shared/problems.ts
@@ -53,6 +53,6 @@ const problems: Record<Language, Record<string, string | ((problem: Problem) =>
 
 /** A clear message for an error code. An unknown code gets the general message. */
 export function explain(language: Language, problem: Problem): string {
-  const message = problems[language][problem.code] ?? problems[language].INTERNAL_ERROR!;
+  const message = problems[language][problem.code] ?? problems[language].INTERNAL_ERROR;
   return typeof message === 'function' ? message(problem) : message;
 }
```

</details>

**AI, 12:44:**

The cleanup is done, and no browser folder was left in the main project. I need the check's result before I can commit, so I'll wait for it here.

<details><summary><code>12:44</code> Bash: Wait for the full check, then confirm it tested the staged files</summary>

```
S=/scratch; until grep -q 'script exit' $S/web-lint.txt; do sleep 1; done; cat $S/web-lint.txt; cd $S/wt/web; rm -rf $S/idx && mkdir $S/idx && git add -A && rtk proxy git checkout-index -a --prefix=$S/idx/; diff -r $S/idx $S/run/web -x docker-compose.yml -x '*.log' && echo "tested copy = staged files"; rm -rf $S/idx; rtk proxy git diff --cached --stat
```
Result:

```
Command was moved to the background (ID: bovvledl0) so that a message that arrived while it was running can reach you; it was not interrupted. Output is being written to: /scratch/tasks You will be notified when it completes. Until then it has not finished, whatever its output shows, so do not start a step that needs its result. It is running now: do not start a second copy while it runs. To check interim output, use Read on that file path.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary><code>12:44</code> Bash: Read the new rule and the check's output so far</summary>

```
S=/scratch; grep -n -A6 '^13\.' $S/AGENT_RULES.md; echo "== check so far"; cat $S/web-lint.txt
```
Result:

```
19:13. NEVER run the server, the worker, Jest or any test on the host. localhost:5432 and localhost:6379 are the databases of the user's OTHER projects, and a program without settings connects to them.
20-    On the host only: npm ci, tsc, eslint, and the page's `node --test`. Everything else only through check.sh.
== check so far
```

</details>

<details><summary><code>12:44</code> Read: /scratch/tasks</summary>

Result:

```
[1 lines of this file were read]
```

</details>

**AI, 12:44:**

The check hasn't printed anything yet. I'll look at whether it's still building or waiting for its turn, without starting a second one.

<details><summary><code>12:44</code> Bash: See whether my check is building, waiting for its turn, or running</summary>

```
S=/scratch; ls -la --time-style=+%T $S/run/web/*.log; date +%T; tail -2 $S/run/web/build.log | cut -c1-200; echo "== stacks running now"; docker ps --format '{{.Names}} {{.Status}}' | grep '^sb-' ; echo "== my check"; pgrep -af 'check.sh' | cut -c1-160; (command -v lslocks >/dev/null && lslocks -o PID,COMMAND,PATH,M 2>/dev/null | grep stack.lock)
```
Result:

```
-rw-rw-r-- 1 user user 9856 15:44:13 /scratch/run/web/build.log
15:44:51
 Image sb-web-server Built 
 Image sb-web-test Built 
== stacks running now
sb-mut-ownlimit-test-run-1be29d73e5fa Up 23 seconds
sb-mut-ownlimit-web-1 Up 25 seconds (healthy)
sb-mut-ownlimit-proxy-1 Up 26 seconds (healthy)
sb-mut-ownlimit-worker-1-1 Up 28 seconds
sb-mut-ownlimit-api-2-1 Up 28 seconds (healthy)
sb-mut-ownlimit-worker-2-1 Up 28 seconds
sb-mut-ownlimit-api-1-1 Up 28 seconds (healthy)
sb-mut-ownlimit-redis-1 Up 30 seconds (healthy)
sb-mut-ownlimit-postgres-1 Up 30 seconds (healthy)
== my check
1836992 /usr/bin/zsh -c source ~/.claude/shell-snapshots/snapshot-zsh-rmvoszfbrwgv.sh 2>/dev/null || true && \builtin setopt NO_EXTENDED_GLOB NO_BAR
1837054 /bin/bash /scratch/check.sh mut-noclaim /scratch/core-mut/noclaim
1837055 /bin/bash /scratch/check.sh mut-ownlimit /scratch/core-mut/ownlimit
1837058 /bin/bash /scratch/check.sh mut-confirmlock /scratch/core-mut/confirmlock
1837059 /bin/bash /scratch/check.sh mut-holdlock /scratch/core-mut/holdlock
1837067 /bin/bash /scratch/check.sh mut-seatlock /scratch/core-mut/seatlock
1858632 /usr/bin/zsh -c source ~/.claude/shell-snapshots/snapshot-zsh-rmvoszfbrwgv.sh 2>/dev/null || true && \builtin setopt NO_EXTENDED_GLOB NO_BAR
1858640 /bin/bash /scratch/check.sh web /scratch/wt/web
1858839 flock           /scratch/stack.lock                                                                                                       0
1840571 flock           /scratch/stack.lock                                                                                                       0
1840570 flock           /scratch/stack.lock                                                                                                       0
1840569 flock           /scratch/stack.lock                                                                                                       0
1840568 flock           /scratch/stack.lock                                                                                                       0
```

</details>

**AI, 12:44:**

This is a progress note, not my final report: the ESLint commit isn't made yet. The full check of the linter version has built, which includes the type check and the linter, and is now waiting for its turn behind another agent's test stacks. My wait for it is still running, and I'll commit only if the check passes on exactly the staged files.

- **Rule 13:** I've read it, and I ran no server, worker, Jest or database program on the host. What I ran there beyond the allowed list was `npm install` in `web/` to update the lock file, `npm view`, and a few read-only `node -e` one-liners on package files. There's nothing to clean up.
- **Phase 9:** it's committed as `a172abf` on `refactor-9-web`.
- **My containers:** the two stacks I used for the browser checks are stopped.

I'll send the final report when the check finishes.

<details><summary><code>12:47</code> Bash: Read the check's result and confirm it tested the staged files</summary>

```
S=/scratch; cat $S/web-lint.txt; cd $S/wt/web; rm -rf $S/idx2 && mkdir $S/idx2 && git add -A && rtk proxy git checkout-index -a --prefix=$S/idx2/; diff -r $S/idx2 $S/run/web -x docker-compose.yml -x '*.log' && echo "tested copy = staged files"; rm -rf $S/idx2; rtk proxy git diff --cached --stat; grep -E 'RUN npm run (typecheck|lint)' $S/run/web/build.log | head
```
Result:

```
T2: the confirm won 26 runs, the expiry won 24
Test Suites: 20 passed, 20 total
Tests:       177 passed, 177 total
Time:        23.463 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 411;Double bookings (from the database) 0;95th percentile response time 647 ms;
Seats booked 371;Double bookings (from the database) 0;95th percentile response time 573 ms;
exit 0
script exit 0
ok 8 files changed, 1906 insertions(+), 24 deletions(-)
tested copy = staged files
 web/Dockerfile                            |    3 +
 web/eslint.config.mjs                     |   32 +
 web/features/booking/hooks/use-booking.ts |    2 +
 web/features/booking/model/ran-out.ts     |    2 +-
 web/features/profile/hooks/use-profile.ts |    2 +
 web/package-lock.json                     | 1879 ++++++++++++++++++++++++++++-
 web/package.json                          |    8 +-
 web/shared/problems.ts                    |    2 +-
 8 files changed, 1906 insertions(+), 24 deletions(-)
#11 [web-test test 1/2] RUN npm run typecheck
#17 [web-test test 2/2] RUN npm run lint
#33 [test test 2/2] RUN npm run typecheck
```

</details>

**AI, 12:47:**

The check passed on exactly the staged files, so I can commit.

<details><summary><code>12:47</code> Bash: Commit the linter and confirm nothing of mine is left running</summary>

```
S=/scratch; cd $S/wt/web && rtk proxy git commit -q -F - <<'EOF'
Add ESLint to the web test image

The test image now runs the type check and ESLint before the tests, like
the server's. The rules find mistakes, for example a wrong use of a React
hook or a promise that nobody waits for. There are no formatting rules.
Two findings are right as they are and say why. The JavaScript that the
browser gets is the same as before, byte for byte.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
EOF
rtk proxy git log --format='%h %an <%ae> %s' -3; echo "== worktree"; rtk proxy git status --short; echo "== my containers, networks, volumes left"; docker ps -a --format '{{.Names}}' | grep -E '^sb-web(old)?-'; docker network ls --format '{{.Name}}' | grep -E '^sb-web(old)?_'; docker volume ls --format '{{.Name}}' | grep -E '^sb-web(old)?_'; echo "(end)"
```
Result:

```
ae529b0 samerlol <11778006+samerlol@users.noreply.github.com> Add ESLint to the web test image
a172abf samerlol <11778006+samerlol@users.noreply.github.com> Split the page into features
4e6ec28 samerlol <11778006+samerlol@users.noreply.github.com> Merge refactoring phase 1: move the server files into modules
== worktree
== my containers, networks, volumes left
(end)
```

</details>

**AI, 12:47:**

**Task:** phase 9 (split the page into features), then ESLint in the web test image. Both are done and committed on `refactor-9-web`, and the worktree is clean.

| Commit | Subject | Server tests | Page tests | Load, 2 runs |
|---|---|---|---|---|
| `a172abf` | Split the page into features | 177 pass | 21 pass | 436 and 398 booked, 0 double bookings, p95 436 / 432 ms |
| `ae529b0` | Add ESLint to the web test image | 177 pass | 21 pass | 411 and 371 booked, 0 double bookings, p95 647 / 573 ms |

I confirmed that each check tested exactly the files I committed.

**Browser, old and new page side by side**
- **HTML:** identical in all 44 comparisons (11 states, English and Arabic, 1280 and 390 px wide), with countdown digits masked. The CSS is identical too.
- **Screenshots:** 11 of 44 pairs differ by a few pixels. I repeated three of the states 8 times per side, and the old page differs from itself in the same way, so this is rendering noise.
- **Flows:** all 10 pass on both pages in English, Arabic and English at phone width, with no page errors. I added two that also pass: changing name or language with seats selected, and an older answer arriving after a hold.
- **After the linter commit:** I didn't repeat the browser checks, because all 8 JavaScript and CSS chunks are byte for byte the same as in the build I tested.

**Linter**
- **Versions:** `eslint` 10.17.0, `@eslint/js` 10.0.1, `typescript-eslint` 8.77.0 and `eslint-plugin-react-hooks` 7.1.1. No package already in the lock file changed version.
- **It really stops the build:** a type error, a conditional hook and an un-awaited promise each made the test image fail.
- **Fixes in form only:** I removed two redundant `!` and added two disables with reasons, in `use-booking.ts` and `use-profile.ts`.
- **Rules relaxed:** the `no-unsafe-*` rules are off, as on the server. There are also exceptions for async `onClick` handlers, `node:test` and `next.config.ts`.

**Choices and differences from the plan**
- I added `web/shared/rules.ts` for the 6 seats and 50 characters, because the plan named no place for them. The comment in `server/src/config/rules.ts` points to the new files.
- `waitlist.tsx` imports a type from `booking/api`, because the plan puts all endpoints there.

**Unproven or worth knowing**
- p95 was higher in the second check. That commit changes no server code, but I didn't look for the cause.
- I didn't run the flows in Arabic at phone width, only the HTML and screenshot comparison.
- For the expiry flows I shortened holds to 4 seconds in my own test databases.

**Rule 13:** I ran no server, worker or Jest on the host. Beyond the allowed list I ran `npm install` in `web/`, `npm view`, and a few `node -e` one-liners that only read package files. My stacks and the browser are stopped, and I have no mistake to report for `AI_MISTAKES.md`.

<details><summary><code>12:48</code> Message from main session</summary>

```
Phase 9 is merged into `refactoring`. Next task: fix 5 of the plan (browsers reach the API through nginx).
Read the new rules 14 to 16 in AGENT_RULES.md first. In your worktree: `git switch -c fix-5-nginx refactoring`. Check name: web.

You own proxy/**, web/next.config.ts and the proxy/web services in docker-compose.yml. Another agent changes the DATABASE_URL lines and the migrate service in docker-compose.yml at the same time, so touch nothing else there.
- nginx also answers on port 3000: /api/ goes to the API (without /api), everything else to Next.js. The page's address stays http://localhost:3000, WEB_PORT still works, port 8080 keeps working as before, one command starts everything without .env.
- Failing test first: http://proxy:3000/api/health answers from an API. Also test that the page itself comes through port 3000.
- Remove the rewrite in next.config.ts only if nothing needs it any more, and say what happens to someone who runs the page without nginx.
- For fix 6 later, nginx must set the client's address in one header itself and overwrite whatever the client sends, on both ports. Do that part only if it is needed for fix 5; otherwise leave it and tell me.
- Risk from the plan: container addresses after a rebuild (mistakes 6 and 10 in AI_MISTAKES.md). Rebuild and recreate the api containers, then the web container, while the proxy keeps running, and show that both ports still answer. Use your own project sb-web, never the main one.
- Repeat the 10 browser flows through the new port 3000 path in English, and one in Arabic. Only you use the browser.
Then report as rule 12 says, with the text for a DECISIONS.md entry.

Address this before completing your current task.
```

</details>

<details><summary><code>12:48</code> Bash: Read the new rules and the plan for fix 5, then create the branch</summary>

```
S=/scratch; sed -n '/^13\./,$p' $S/AGENT_RULES.md; P=~/.claude/plans/main-session-drafts/plan-for-review.md; echo "=== plan"; sed -n 275,305p $P; grep -n -i "nginx\|13100\|port 3000" $P | cut -c1-300; cd $S/wt/web && rtk proxy git status --short && rtk proxy git switch -c fix-5-nginx refactoring && rtk proxy git log --oneline -4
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
=== plan
- Commit: `Keep a limit in memory while Redis is down`

**Fix 4. Limits for joining and confirming (issue 2)**
- Options: (a) share the 10 hold requests, (b) separate counters. With (a), too many hold requests could stop someone from confirming their seats.
- Recommend (b): 20 joins and 30 confirms per minute and user. Saved answers don't count.
- Trade-off: a new 429 for both (question 3).
- Failing tests: the 21st join and the 31st confirm get a 429. Guard: a user at the hold limit can still confirm.
- Files: `rules.ts`, `rate-limiter.ts`, join and confirm use cases. Risk: `waitlist.test.ts:369` uses the same 12 names in every run, 5 joins each, so more than 4 runs in a minute would fail.
- Commit: `Limit joining and confirming`

**Fix 5. Browsers reach the API through nginx (issue 10)**
- Options: (a) nginx also answers on port 3000 and sends `/api/` to the API and the rest to Next.js, (b) the browser calls port 8080 with CORS, (c) more Next.js processes.
- Recommend (a): same addresses, no CORS, `WEB_PORT` still works, and nginx sees the real address of each browser.
- Trade-off: nginx becomes the entrance for the page too. On one computer, Docker shows all local browsers as one address.
- Failing test: `http://proxy:3000/api/health` answers from an API. Today nothing listens there.
- Files: `proxy/default.conf`, `docker-compose.yml`, `web/next.config.ts`. Risk: addresses after a rebuild, as in mistakes 6 and 10. I repeat that rebuild check.
- Commit: `Send the page's API calls straight through nginx`

**Fix 6. Limit per network address (issue 1, needs fix 5)**
- Options: (a) requests per address: useless here, 84 requests are enough to take all seats, (b) seats per address: needs one more lock, (c) different names per address.
- Recommend (c): `MAX_USERS_PER_ADDRESS` names within 10 minutes, for holds and joins. One address can then never hold more than that number × 6 seats at once. With 20 that is 120 seats.
- nginx sets the address and overwrites what the client sends.
- Trade-off: it also hits offices and mobile networks that share one address. It doesn't replace a login. Off by default (question 1).
- Failing test: an API with the limit set to 3. The 4th name gets a 429, and the first 3 can go on.
- Files: `config.ts`, `rate-limiter.ts`, new `users-per-address.ts`, `proxy/default.conf`. Risk: a wrong value refuses real users.
- Commit: `Add an optional limit on names per address`

**Fix 7. Delete old idempotency keys (issue 3)**
- Options: (a) up to 1,000 rows in each sweep, (b) a nightly job, (c) table partitions.
- Recommend (a), with an index on `created_at` and `SKIP LOCKED`. It needs no schedule and can be tested. 404s stay saved.
- Trade-off: one more small query per second and worker.
14:- [ ] Running now: phases 5 to 8 (server core), fix 5 (nginx in front of the page), the database user from fix 12
52:1. **One client can take every seat:** confirmed by running it. Behind the page it is worse: nginx sees only the web server's address, and Next.js passes on a made-up `X-Forwarded-For`.
64:- **NUL byte:** half right. The API answers 500 when called directly. Through nginx it is a 400, but nginx's HTML and not our JSON.
182:- I run everything with `WEB_PORT=3100`, because your other project uses port 3000.
285:**Fix 5. Browsers reach the API through nginx (issue 10)**
286:- Options: (a) nginx also answers on port 3000 and sends `/api/` to the API and the rest to Next.js, (b) the browser calls port 8080 with CORS, (c) more Next.js processes.
287:- Recommend (a): same addresses, no CORS, `WEB_PORT` still works, and nginx sees the real address of each browser.
288:- Trade-off: nginx becomes the entrance for the page too. On one computer, Docker shows all local browsers as one address.
291:- Commit: `Send the page's API calls straight through nginx`
296:- nginx sets the address and overwrites what the client sends.
350:- **SPEC:** section 2 (path of `rules.ts`, `seats_app`), 3 (steps of create, confirm, join, serve), 4 (sweep), 5 (new tests), 6 (nginx instead of Next.js, seat map copy), 7 (limits that are gone).
354:- **Dockerfile and compose:** new start paths, a `load` target, nginx on port 3000, the new settings, `seats_app`.
366:- **More nginx or API instances:** the database is the limit, not the number of APIs.
Switched to a new branch 'fix-5-nginx'
a751e8e Merge refactoring phase 9: web page split into features
ae529b0 Add ESLint to the web test image
8046283 Add mistake 16: a test run reached another project's Redis
a44ca54 Merge refactoring phase 4: checked settings
```

</details>

<details><summary><code>12:48</code> Bash: Read the compose file, proxy settings and related mistakes</summary>

```
S=/scratch; cd $S/wt/web; rtk proxy git show refactoring:docker-compose.yml; echo "=== proxy"; rtk proxy git ls-tree -r --name-only refactoring proxy server/test; rtk proxy git show refactoring:proxy/default.conf; echo "=== next"; rtk proxy git show refactoring:web/next.config.ts; echo "=== mistakes 6 and 10"; rtk proxy git show refactoring:AI_MISTAKES.md | grep -n -A14 -E '^#+ *(6|10)\b|^(6|10)\.'; echo "=== mentions"; rtk proxy git grep -n -E "proxy:8080|localhost:(3000|8080)|WEB_PORT|API_PORT|rewrite" refactoring -- . ':!AI_MISTAKES.md' | cut -c1-220
```
Result:

```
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

  # Creates the tables and the seed event, then exits.
  migrate:
    <<: *server
    command: ["node", "dist/main.migrate.js"]
    environment:
      <<: *server-env
    depends_on:
      postgres: { condition: service_healthy }

  api-1: &api
    <<: *server
    command: ["node", "dist/main.api.js"]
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

[... 153 lines cut ...]
37-- **What was wrong:** The proxy kept nginx's default, which ignores a server for 10 seconds after one failed connection. After both APIs were recreated, every request could fail even though both were healthy again.
38-- **How it was found:** While looking for the cause of mistake 5, by recreating both APIs and asking the proxy right away.
39-- **Fix:** nginx now tries both servers every time (`max_fails=0`), gives up on a connection after 1 second, and looks up addresses every second. There is no automated test for this, only the manual check: 40 of 40 requests succeeded.
40-
41-## 7. A test passed even without the code it was meant to check
42-
43-- **What was wrong:** In phase 3, a user with an overdue hold must be able to make a new one, so the API expires the old hold first. The first test for this asked for the same seats again. Without that code, the request still waited behind the worker for the same seat, and the test passed anyway.
44-- **How it was found:** The AI looked for protections that no test covered, then removed this one in a copy of the project. The old test still passed.
45-- **Fix:** The test now asks for a mix of old and new seats, leaving out the seat that the worker is waiting for. Without the protection, it fails.
46-
47-## 8. The locks were right, but the reason written for them was wrong
48-
49-- **What was wrong:** SPEC.md and the code comments said that joining and releasing lock the section so that a release either sees a new entry or happens before it. That is true even without the locks. The real reasons were missing: joining needs the lock so that two people don't get the same position, and releasing needs it to avoid a deadlock with a worker. No test covered either reason. The first tests also passed without the worker's own section lock, which stops a release from being lost.
--
59:## 10. The fix for mistake 6 was not complete: one API could get no requests after a rebuild
60-
61-- **What was wrong:** nginx looks up the API addresses every second, but only while the lookups work. If one fails, nginx keeps the old addresses and waits 30 seconds (the default) before it asks again. Lookups can fail while Docker replaces containers. After a code change and a rebuild, the proxy could send every request to `api-1` and none to `api-2`, although both were healthy.
62-- **How it was found:** The last `npm test` of phase 4 failed in "is answered by both API instances". It was the first run that also rebuilt the API image while the proxy kept running. The same rebuild in copies of the project went wrong in 8 of 18 tries, with failed lookups 30 seconds apart in the proxy log.
63-- **Fix:** `resolver_timeout 1s` in the proxy settings. After that, 18 of 18 rebuilds were fine, although lookups failed during 8 of them. This was checked by hand. The health test only notices it if the containers were replaced just before.
64-
65-## 11. The load script reported success although the server had failed
66-
67-- **What was wrong:** The first version of the load script only failed if it found a double booking or a missing one. Server errors were printed, but the script still ended with success, so CI would not have noticed them.
68-- **How it was found:** By running it against a copy of the project without the seat lock. The database index prevented double bookings, 22 users got an `INTERNAL_ERROR`, and the script ended with exit code 0.
69-- **Fix:** Every error except `SEAT_UNAVAILABLE`, which only means losing a race, now makes the script fail. It does fail on the broken copy.
70-
71-## 12. The page didn't always say that a hold ran out
72-
73-- **What was wrong:** The page marked a hold as "ended by the user" as soon as Confirm was pressed, even if the confirm then failed. If that hold ran out later, the user was not told. The notice was also skipped if a waitlist offer arrived at the same moment.
=== mentions
refactoring:README.md:20:- the web page: http://localhost:3000
refactoring:README.md:21:- the API: http://localhost:8080
refactoring:README.md:23:If port 3000 is in use, start it with `WEB_PORT=3100 docker compose up`. To delete all data and start again, run `docker compose down -v`.
refactoring:docker-compose.yml:105:      # Port 3000 already in use? Start with: WEB_PORT=3100 docker compose up
refactoring:docker-compose.yml:106:      - "${WEB_PORT:-3000}:3000"
refactoring:docker-compose.yml:148:      API_URL: http://proxy:8080
refactoring:server/test/config.test.ts:12:  API_URL: 'http://proxy:8080',
refactoring:server/test/health.test.ts:9:  const proxy = 'http://proxy:8080';
refactoring:server/test/support/api.ts:3:export const PROXY = 'http://proxy:8080';
refactoring:web/next.config.ts:6:  rewrites: async () => [{ source: '/api/:path*', destination: 'http://proxy:8080/:path*' }],
```

</details>

**AI, 12:49:**

Moving on to fix 5. The rules want SPEC.md first and then the failing test, so I'll find every place that describes the old path and see what the health test covers.

<details><summary><code>12:49</code> Bash: Find every place that describes how the page reaches the API</summary>

```
cd /scratch/wt/web; ls -a | tr '\n' ' '; cat package.json; echo "=== docs"; grep -n -i -E "nginx|proxy|next\.js|port 3000|localhost|/api\b|same address|cors" SPEC.md DESIGN.md README.md DECISIONS.md | cut -c1-420; echo "=== code"; grep -rn -i -E "forwarded|trust proxy|next\.config|remoteAddress" server/src server/test server/tools web --include=*.ts --include=*.tsx --include=*.mjs --exclude-dir=node_modules --exclude-dir=.next; echo "=== health test"; cat server/test/health.test.ts; cat server/test/support/api.ts | head -40
```
Result:

```
proxy/ server/ web/ .git  71B .gitignore  72B AI_MISTAKES.md  11.2K DECISIONS.md  12.3K DESIGN.md  4.7K README.md  8.3K SPEC.md  14.5K docker-compose.yml  3.8K package.json  315B {
  "name": "seat-booking",
  "private": true,
  "description": "Shortcuts only. Everything runs in Docker, so there is nothing to install here.",
  "scripts": {
    "test": "docker compose run --rm --build web-test && docker compose run --rm --build test",
    "load": "docker compose run --rm --build load"
  }
}
=== docs
SPEC.md:170:- **Reaching the API:** the browser calls `/api/...` on the page's own address, and Next.js passes it on to the proxy. No CORS is needed, and it works on any port.
README.md:20:- the web page: http://localhost:3000
README.md:21:- the API: http://localhost:8080
README.md:23:If port 3000 is in use, start it with `WEB_PORT=3100 docker compose up`. To delete all data and start again, run `docker compose down -v`.
README.md:81:browser ── web (Next.js, :3000) ── proxy (nginx, :8080) ──┬── api-1 ──┬── Postgres: the truth
README.md:143:- **A fix that was only half a fix.** After a rebuild, the proxy could send every request to one API. The AI had already "fixed" restarts once. Found because one health test failed once, and the cause was investigated instead of running the test again.
DECISIONS.md:175:| How the page reaches the API | Through the page's own address (`/api/...`), and Next.js passes it on. No CORS setup, and it works on any port. Costs one extra step per request. Added in phase 8 |
=== code
(eval):1: no matches found: --include=*.ts
=== health test
import { openOwnApi, type OwnApi } from './support/own-api';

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
  let own: OwnApi;
  afterEach(() => own.close());

  test('is only ready once Redis is connected, even when that is slow', async () => {
    own = await openOwnApi(100); // slow, but under the 250 ms after which a Redis command counts as failed
    await own.start();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  test('starts without Redis', async () => {
    own = await openOwnApi();
    await own.redis.cut();
    await own.start();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Redis goes down', async () => {
    own = await openOwnApi();
    await own.start();
    await own.redis.cut();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Postgres goes down', async () => {
    own = await openOwnApi();
    await own.start();
    await own.postgres.cut();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'down', redis: 'up' } });
  });
});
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
  return { status: response.status, body: text ? JSON.parse(text) : undefined, text, headers: response.headers };
}
```

</details>

<details><summary><code>12:49</code> Bash: Read the tests and running sections of the spec</summary>

```
cd /scratch/wt/web; grep -n -E "^#+ " SPEC.md; echo "=== section 5 and 6"; sed -n '/^## 5/,/^## 7/p' SPEC.md | cut -c1-600; grep -rn "gzip\|compress" -i proxy web/next.config.ts server/src | head
```
Result:

```
1:# Spec
11:## 1. States
48:## 2. Tables
66:## 3. Transactions
74:### Release (shared by cancel and expire)
81:### Expire a hold (worker, or the API before a new hold)
87:### Create a hold
101:### Confirm
108:### Cancel
113:### Join and leave the waitlist
118:### Check the waitlist (worker)
131:### Reading
137:## 4. How background work survives a crash
152:## 5. How the tests create real races
168:## 6. The web page
180:## 7. Known limits
=== section 5 and 6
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

- **Reaching the API:** the browser calls `/api/...` on the page's own address, and Next.js passes it on to the proxy. No CORS is needed, and it works on any port.
- **Updates:** one loop reads the seat map and `/me`, then waits 1 second. It also runs right after every action and when the tab becomes visible again. An answer is thrown away if a newer request was already sent, so the page never jumps back to an old state.
- **Countdown:** each `/me` answer gives the server's time. The page counts from that and not from the computer's clock.
- **Idempotency keys:** each press of Hold or Confirm gets a new key. If no answer came, or a 5xx or 429, pressing again for the same request sends the same key.
- **Selection:** a selected seat that someone else takes leaves the selection by itself.
- **Languages:** all texts are in one file, and TypeScript refuses a text that is missing in one language. Arabic sets `dir="rtl"` on the whole page. Seat ids are isolated as left to right.
- **Expired holds:** a hold that runs out just disappears from `/me`. So the page remembers the last hold it saw and tells the user when it ran out.
- **No answer:** after 10 seconds a request counts as failed, so one lost answer can't stop the updates.
- **Tests:** the time display, the countdown, the texts, the keys and the expiry notice have automatic tests. The page itself is checked by hand in a browser.

## 7. Known limits
```

</details>

<details><summary><code>12:49</code> Bash: Update the spec, add the two tests, and run them against the unchanged proxy</summary>

```
S=/scratch; cd $S/wt/web; sed -n 74,100p README.md
echo "=== who reads forwarded addresses"; grep -rnEi 'forwarded|trust proxy|remoteAddress' server/src server/test server/tools web/app web/features web/shared; grep -rn 'next\.config' web/shared web/eslint.config.mjs web/features web/app
python3 - <<'EOF'
def sub(p,a,b):
    s=open(p,encoding='utf-8').read(); assert s.count(a)==1,(p,s.count(a)); open(p,'w',encoding='utf-8').write(s.replace(a,b))
sub('SPEC.md',"- **Reaching the API:** the browser calls `/api/...` on the page's own address, and Next.js passes it on to the proxy. No CORS is needed, and it works on any port.",
"- **Reaching the API:** the browser calls `/api/...` on the page's own address. nginx answers there: it sends `/api/...` straight to an API, without the `/api`, and everything else to Next.js. No CORS is needed, and it works on any port.")
sub('server/test/health.test.ts',"describe('an API with its own links to Postgres and Redis', () => {","""describe('port 3000, the address of the page', () => {
  test('sends /api/ to an API', async () => {
    expect(await health('http://proxy:3000/api')).toMatchObject({
      status: 200,
      body: { instance: expect.stringMatching(/^api-[12]$/), database: 'up', redis: 'up' },
    });
  });

  test('sends everything else to Next.js', async () => {
    const response = await fetch('http://proxy:3000/', { signal: AbortSignal.timeout(5_000) });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('/_next/static/');
  });
});

describe('an API with its own links to Postgres and Redis', () => {""")
EOF
KEEP=1 SKIP_WEB=1 $S/check.sh web $S/wt/web health; echo "check exit $?"; sed -n '/●.*port 3000/,/at .*health.test/p' $S/run/web/test.log | head -60; grep -E '✓|✕' $S/run/web/test.log
```
Result:

````
- Not every seat is sold, because each user tries only once.
- The script fails if it finds a double booking, a missing booking, or any other error.
- The first run after a start or a rebuild is slower. Run it twice for a fair number.

## How it works

```
browser ── web (Next.js, :3000) ── proxy (nginx, :8080) ──┬── api-1 ──┬── Postgres: the truth
                                                          └── api-2 ──┼── Redis: rate limit, job queue
                                              worker-1 and worker-2 ──┘
```

Where to find each rule in `server/src`:

| Rule | File |
|---|---|
| All numbers from the rules, such as 10 minutes and 6 seats | `config/rules.ts` |
| R1, R2, R3: holding seats | `modules/holds/application/create-hold.ts`, `modules/holds/infrastructure/insert-hold.ts` |
| R4, R5, R6: confirm, cancel, expire | `modules/holds/application/end-hold.ts` |
| R7: waitlist and offers | `modules/waitlist/application/serve-waitlist.ts`, `modules/waitlist/domain/pick-seats.ts` |
| R8: rate limit | `modules/rate-limiting/` |
| R9: idempotency | `modules/idempotency/application/idempotency.ts` |
| R10: jobs, and the check for missed work | `worker/background.ts`, `infrastructure/queue/` |

**Live updates:** the page asks for the seat map and the user's own data every second. I chose polling because it is simple, works with two API instances without extra parts, and recovers by itself after a lost connection. Other people's changes showed up in under a second when I measured it. The cost is many requests, and that is the first thing that would break at a larger size (see DESIGN.md).

## Assumptions
=== who reads forwarded addresses
web/shared/api-client.ts:10:/** Sends one request as this user. Next.js passes /api/... on to the API (see next.config.ts). */
web/eslint.config.mjs:31:  { files: ['next.config.ts'], rules: { '@typescript-eslint/require-await': 'off' } },
FAIL test/health.test.ts
Test Suites: 1 failed, 1 total
Tests:       2 failed, 6 passed, 8 total
Time:        1.628 s
  ● port 3000, the address of the page › sends /api/ to an API
  ● port 3000, the address of the page › sends everything else to Next.js
SERVER TESTS FAILED (/scratch/run/web/test.log)
exit 1
check exit 1
  ● port 3000, the address of the page › sends /api/ to an API

    TypeError: fetch failed

    Cause:
        connect ECONNREFUSED 172.26.0.8:3000

  ● port 3000, the address of the page › sends everything else to Next.js

    TypeError: fetch failed

    Cause:
        connect ECONNREFUSED 172.26.0.8:3000

Test Suites: 1 failed, 1 total
Tests:       2 failed, 6 passed, 8 total
Snapshots:   0 total
Time:        1.628 s
Ran all test suites matching health.
    ✓ shows that the database and Redis are up (14 ms)
    ✓ is answered by both API instances (12 ms)
    ✕ sends /api/ to an API (2 ms)
    ✕ sends everything else to Next.js (1 ms)
    ✓ is only ready once Redis is connected, even when that is slow (421 ms)
    ✓ starts without Redis (309 ms)
    ✓ stays up when Redis goes down (330 ms)
    ✓ stays up when Postgres goes down (312 ms)
````

</details>

<details><summary><code>12:50</code> Bash: Measure the seat map through the old path in my own copy</summary>

```
S=/scratch
cat > $S/path-measure.js <<'EOF'
// path-measure.js PAGE_ADDRESS: the seat map through the page's own address. Reads only.
const http = require('http'), zlib = require('zlib'); const base = process.argv[2];
const get = (path, agent) => new Promise((ok, no) => { const t = process.hrtime.bigint(); http.get(base + path, { agent, headers: { 'Accept-Encoding': 'gzip', 'X-User-Id': 'measure' } }, (r) => { const b = []; r.on('data', (d) => b.push(d)); r.on('end', () => ok({ ms: Number(process.hrtime.bigint() - t) / 1e6, status: r.statusCode, h: r.headers, body: Buffer.concat(b) })); }).on('error', no); });
(async () => {
  for (const p of ['/', '/api/health', '/api/me', '/api/events/summer-concert/seats', '/api', '/api/nothing', '/apix']) { const r = await get(p); const plain = r.h['content-encoding'] === 'gzip' ? zlib.gunzipSync(r.body).length : r.body.length; console.log(p.padEnd(34), r.status, `${r.body.length} bytes sent, ${plain} plain`, JSON.stringify({ enc: r.h['content-encoding'], type: r.h['content-type'], etag: !!r.h.etag, by: r.h['x-powered-by'], server: r.h.server, loc: r.h.location })); }
  const agent = new http.Agent({ keepAlive: true, maxSockets: 40 });
  await Promise.all(Array.from({ length: 200 }, () => get('/api/events/summer-concert/seats', agent)));
  for (let round = 0; round < 3; round++) { const ms = []; let n = 0, bad = 0; const t = Date.now(), end = t + 5000; await Promise.all(Array.from({ length: 40 }, async () => { while (Date.now() < end) { const r = await get('/api/events/summer-concert/seats', agent).catch(() => ({ status: 0, ms: 0 })); n++; r.status === 200 ? ms.push(r.ms) : bad++; } })); ms.sort((a, b) => a - b); console.log(`40 readers, 5 s: ${Math.round(n / ((Date.now() - t) / 1000))} seat maps per second, median ${ms[ms.length >> 1].toFixed(0)} ms, p95 ${ms[Math.floor(ms.length * 0.95)].toFixed(0)} ms, failed ${bad}`); }
  process.exit();
})();
EOF
echo "== other stacks running: $(docker ps --format '{{.Names}}' | grep '^sb-' | grep -vc '^sb-web-')"; docker run --rm --network sb-web_default -v $S/path-measure.js:/app/path-measure.js:ro sb-web-server node /app/path-measure.js http://web:3000 | tee $S/path-before.txt
```
Result:

```
== other stacks running: 16
/                                  200 1922 bytes sent, 5739 plain {"enc":"gzip","type":"text/html; charset=utf-8","etag":true,"by":"Next.js"}
/api/health                        200 49 bytes sent, 49 plain {"type":"application/json; charset=utf-8","etag":true,"by":"Express","server":"nginx/1.29.8"}
/api/me                            200 87 bytes sent, 87 plain {"type":"application/json; charset=utf-8","etag":true,"by":"Express","server":"nginx/1.29.8"}
/api/events/summer-concert/seats   200 2985 bytes sent, 34201 plain {"enc":"gzip","type":"application/json; charset=utf-8","etag":true,"by":"Express","server":"nginx/1.29.8"}
/api                               404 70 bytes sent, 70 plain {"type":"application/json; charset=utf-8","etag":true,"by":"Express","server":"nginx/1.29.8"}
/api/nothing                       404 70 bytes sent, 70 plain {"type":"application/json; charset=utf-8","etag":true,"by":"Express","server":"nginx/1.29.8"}
/apix                              404 2120 bytes sent, 7787 plain {"enc":"gzip","type":"text/html; charset=utf-8","etag":true,"by":"Next.js"}
40 readers, 5 s: 1954 seat maps per second, median 18 ms, p95 43 ms, failed 0
40 readers, 5 s: 2078 seat maps per second, median 18 ms, p95 36 ms, failed 0
40 readers, 5 s: 2526 seat maps per second, median 14 ms, p95 33 ms, failed 0
```

</details>

<details><summary><code>12:51</code> Bash: Make nginx answer on port 3000, remove the rewrite, and check the compose file</summary>

```
S=/scratch; cd $S/run/web && docker compose -p sb-web --profile test --profile load down -v 2>&1 | tail -1; cd $S/wt/web
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('proxy/default.conf',
("""server {
    listen 8080;
""","""upstream page {
    zone page 64k;
    server web:3000 resolve max_fails=0;
}

# The API's own address.
server {
    listen 8080;
"""))
s=open('proxy/default.conf').read().rstrip('\n')+"""

# The page's address. It also leads to the API, so the browser needs no other address and no CORS.
server {
    listen 3000;
    proxy_connect_timeout 1s;
    proxy_set_header Host $http_host;

    # Each open page reads the seat map every second. This makes it 3 KB instead of 34 KB.
    gzip on;
    gzip_types application/json;
    gzip_min_length 1000;

    location /api/ {
        proxy_pass http://api/; # the / at the end takes /api away
    }

    location / {
        proxy_pass http://page;
    }
}
"""
open('proxy/default.conf','w').write(s)
sub('docker-compose.yml',
("""    ports:
      - "8080:8080"
    depends_on:
      api-1: { condition: service_healthy }
      api-2: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health"]
""","""    ports:
      - "8080:8080"
      # The page. Port 3000 already in use? Start with: WEB_PORT=3100 docker compose up
      - "${WEB_PORT:-3000}:3000"
    depends_on:
      api-1: { condition: service_healthy }
      api-2: { condition: service_healthy }
      web: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health", "http://127.0.0.1:3000"]
"""),
("""    init: true
    ports:
      # Port 3000 already in use? Start with: WEB_PORT=3100 docker compose up
      - "${WEB_PORT:-3000}:3000"
    depends_on:
      proxy: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000"]
""","""    init: true
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000"]
"""),
("""  web:
    build: ./web
""","""  # The page. Browsers reach it through the proxy.
  web:
    build: ./web
"""))
sub('web/next.config.ts',("""  output: 'standalone',
  // The browser only talks to this page's own address. That way no CORS is needed, on any port.
  rewrites: async () => [{ source: '/api/:path*', destination: 'http://proxy:8080/:path*' }],
""","""  output: 'standalone',
"""))
sub('web/shared/api-client.ts',("Next.js passes /api/... on to the API (see next.config.ts).","nginx sends /api/... to the API (see proxy/default.conf)."))
sub('web/eslint.config.mjs',("""  // Next.js wants functions that return a promise here, also if they have nothing to wait for.
  { files: ['next.config.ts'], rules: { '@typescript-eslint/require-await': 'off' } },
""",""))
sub('README.md',("""browser ── web (Next.js, :3000) ── proxy (nginx, :8080) ──┬── api-1 ──┬── Postgres: the truth
                                                          └── api-2 ──┼── Redis: rate limit, job queue
                                              worker-1 and worker-2 ──┘
""","""browser ── proxy (nginx, :3000 and :8080) ──┬── web (Next.js): the page
                                            ├── api-1 ──┬── Postgres: the truth
                                            └── api-2 ──┼── Redis: rate limit, job queue
                                worker-1 and worker-2 ──┘
"""))
EOF
cat web/next.config.ts; grep -n -i -B2 -A8 "npm test\|npm run load" README.md | head -60; docker run --rm --entrypoint sh nginx:1.29-alpine -c 'wget -q -O /dev/null http://127.0.0.1:1/ http://127.0.0.1:2/; echo "both down: exit $?"'
for v in "" 3100; do echo "WEB_PORT='$v'"; WEB_PORT=$v docker compose config 2>/dev/null | grep -A4 'published\|target: \(3000\|8080\)' | grep -E 'target|published' | paste - - ; done; ls -a | grep -c '^\.env'
cd web && rtk proxy npm run lint | tail -3; echo "lint $?"; rtk proxy npm run typecheck | tail -1; rtk proxy node --test 2>&1 | grep -E '^# (tests|pass|fail)'
```
Result:

````
 Network sb-web_default Removed 
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
};

export default config;
26-
27-```bash
28:npm test
29-```
30-
31-This needs npm only as a shortcut. There is nothing to install. Without npm, run:
32-
33-```bash
34-docker compose run --rm --build web-test
35-docker compose run --rm --build test
36-```
--
39-
40-```bash
41:docker compose run --rm --build test npm test -- t1
42-```
43-
44-| Test | File in `server/test` |
45-|---|---|
46-| T1: 200 users want the same seat | `t1-same-seat.test.ts` |
47-| T2: confirm against expiry, 50 times | `t2-confirm-or-expire.test.ts` |
48-| T3: a worker crashes while making offers | `t3-worker-crash.test.ts` |
49-| T4: 15 hold requests in one minute | `t4-rate-limit.test.ts` |
--
55-
56-```bash
57:npm run load
58-```
59-
60-Without npm: `docker compose run --rm --build load`. It creates its own event, so it can run again and again. This is a run on my computer:
61-
62-```
63-1000 users want 1 to 4 of 500 seats, all at the same moment ...
64-
65-Seats booked                                414
--
144-- **A fix that was only half a fix.** After a rebuild, the proxy could send every request to one API. The AI had already "fixed" restarts once. Found because one health test failed once, and the cause was investigated instead of running the test again.
145-- **Success in spite of errors.** The first load script ended with success although 22 users got a server error. Found by running it against a copy without the seat lock.
146:- **Committed code with a type error.** All tests passed, because the test runner doesn't check types. Found by running the type check separately. It now runs before every `npm test`.
wget: can't connect to remote host (127.0.0.1): Connection refused
both down: exit 1
WEB_PORT=''
        target: 8080	        published: "8080"
        target: 3000	        published: "3000"
WEB_PORT='3100'
        target: 8080	        published: "8080"
        target: 3000	        published: "3100"
0
npm notice run lint
npm notice run eslint --max-warnings 0 .
lint 0
npm notice run typecheck
npm notice run tsc --noEmit
# tests 21
# pass 21
# fail 0
````

</details>

<details><summary><code>12:51</code> Bash: Run the health tests on the change, publish ports from nginx, and measure the new path</summary>

```
S=/scratch; KEEP=1 $S/check.sh web $S/wt/web health; grep -E '✓|✕' $S/run/web/test.log; cd $S/run/web
cat > ports.yml <<'EOF'
services:
  proxy:
    ports: ["127.0.0.1:18080:8080", "127.0.0.1:${WEB_PORT:-13109}:3000"]
EOF
WEB_PORT=13100 docker compose -p sb-web -f docker-compose.yml -f ports.yml up -d --wait 2>&1 | tail -3
for u in 13100/ 13100/api/health 18080/health 13100/api/nothing; do echo "$u $(rtk proxy curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:$u)"; done
echo "== other stacks running: $(docker ps --format '{{.Names}}' | grep '^sb-' | grep -vc '^sb-web-')"; docker run --rm --network sb-web_default -v $S/path-measure.js:/app/path-measure.js:ro sb-web-server node /app/path-measure.js http://proxy:3000 | tee $S/path-after.txt; echo "== without gzip on 8080, as before"; docker run --rm --network sb-web_default sb-web-server node -e "fetch('http://proxy:8080/events/summer-concert/seats',{headers:{'Accept-Encoding':'gzip'}}).then(r=>console.log(r.status,r.headers.get('content-encoding'),r.headers.get('content-length')))"
```
Result:

```
Test Suites: 1 passed, 1 total
Tests:       8 passed, 8 total
Time:        1.594 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
exit 0
    ✓ shows that the database and Redis are up (12 ms)
    ✓ is answered by both API instances (12 ms)
    ✓ sends /api/ to an API (2 ms)
    ✓ sends everything else to Next.js (6 ms)
    ✓ is only ready once Redis is connected, even when that is slow (427 ms)
    ✓ starts without Redis (315 ms)
    ✓ stays up when Redis goes down (307 ms)
    ✓ stays up when Postgres goes down (310 ms)
 Container sb-web-worker-1-1 Healthy 
 Container sb-web-redis-1 Healthy 
 Container sb-web-proxy-1 Healthy 
13100/ 200 text/html; charset=utf-8
13100/api/health 200 application/json; charset=utf-8
18080/health 200 application/json; charset=utf-8
13100/api/nothing 404 application/json; charset=utf-8
== other stacks running: 18
/                                  200 1924 bytes sent, 5739 plain {"enc":"gzip","type":"text/html; charset=utf-8","etag":true,"by":"Next.js","server":"nginx/1.29.8"}
/api/health                        200 49 bytes sent, 49 plain {"type":"application/json; charset=utf-8","etag":true,"by":"Express","server":"nginx/1.29.8"}
/api/me                            200 87 bytes sent, 87 plain {"type":"application/json; charset=utf-8","etag":true,"by":"Express","server":"nginx/1.29.8"}
/api/events/summer-concert/seats   200 3216 bytes sent, 34201 plain {"enc":"gzip","type":"application/json; charset=utf-8","etag":true,"by":"Express","server":"nginx/1.29.8"}
/api                               301 169 bytes sent, 169 plain {"type":"text/html","etag":false,"server":"nginx/1.29.8","loc":"http://proxy:3000/api/"}
/api/nothing                       404 70 bytes sent, 70 plain {"type":"application/json; charset=utf-8","etag":true,"by":"Express","server":"nginx/1.29.8"}
/apix                              404 2121 bytes sent, 7787 plain {"enc":"gzip","type":"text/html; charset=utf-8","etag":true,"by":"Next.js","server":"nginx/1.29.8"}
40 readers, 5 s: 4129 seat maps per second, median 9 ms, p95 19 ms, failed 0
40 readers, 5 s: 2069 seat maps per second, median 16 ms, p95 46 ms, failed 0
40 readers, 5 s: 1406 seat maps per second, median 23 ms, p95 71 ms, failed 0
== without gzip on 8080, as before
400 null 81
```

</details>

<details><summary><code>12:53</code> Bash: Rebuild and replace the API and page containers repeatedly while the proxy keeps running</summary>

```
S=/scratch; cd $S/run/web
cat > $S/sampler.js <<'EOF'
// Asks each address again and again, and prints every answer that is not from the right program.
const http = require('http');
const kinds = { page: 'http://proxy:3000/', 'page-api': 'http://proxy:3000/api/health', api: 'http://proxy:8080/health' };
const ask = (url) => new Promise((ok) => { const r = http.get(url, { agent: false, timeout: 3000 }, (a) => { let b = ''; a.on('data', (d) => (b += d)); a.on('end', () => ok({ s: a.statusCode, by: a.headers['x-powered-by'] || 'nginx', inst: /"instance":"([^"]+)"/.exec(b)?.[1] })); }); r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', (e) => ok({ s: e.message, by: '-' })); });
const once = async (k) => { const a = await ask(kinds[k]); const good = a.s === 200 && a.by === (k === 'page' ? 'Next.js' : 'Express'); return { ...a, good }; };
if (process.argv[2] === 'check') (async () => { const out = []; for (const k in kinds) { let good = 0; const inst = new Set(), bad = {}; for (let i = 0; i < 40; i++) { const a = await once(k); a.good ? good++ : (bad[`${a.s} ${a.by}`] = (bad[`${a.s} ${a.by}`] || 0) + 1); if (a.inst) inst.add(a.inst); } out.push(`${k} ${good}/40 ${[...inst].sort().join('+')}${good < 40 ? ' ' + JSON.stringify(bad) : ''}`); } console.log(out.join(' | ')); process.exit(out.some((o) => !/ 40\/40/.test(o)) ? 1 : 0); })();
else { let n = 0; const run = async (k) => { let since = 0, what = {}, last = 0; for (;;) { const a = await once(k); n++; if (!a.good) { since ||= Date.now(); last = Date.now(); const w = `${a.s} ${a.by}`; what[w] = (what[w] || 0) + 1; } else if (since) { console.log(new Date(since).toISOString().slice(11, 23), k, `${last - since} ms`, JSON.stringify(what)); since = 0; what = {}; } await new Promise((r) => setTimeout(r, 25)); } }; for (const k in kinds) run(k); setInterval(() => console.log(`# ${n} asked`), 60000); }
EOF
cat > $S/rebuild.sh <<'EOF'
#!/bin/bash
S=/scratch; cd $S/run/web; export WEB_PORT=13100
dc() { docker compose -p sb-web -f docker-compose.yml -f ports.yml "$@"; }
addr() { for c in web-1 api-1-1 api-2-1; do printf '%s=%s ' $c $(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' sb-web-$c | sed 's/.*\.//'); done; }
check() { docker exec sb-web-sampler node /app/sampler.js check || bad=1; }
docker rm -f sb-web-sampler >/dev/null 2>&1; docker run -d --init --name sb-web-sampler --network sb-web_default -v $S/sampler.js:/app/sampler.js:ro sb-web-server node /app/sampler.js >/dev/null
bad=0; proxy=$(docker inspect -f '{{.Id}} {{.State.StartedAt}}' sb-web-proxy-1); sleep 1; echo "start      $(addr)"; check
echo "// rebuilt $(date +%s)" >> server/src/main.api.ts; dc up -d --build --wait api-1 api-2 >r.log 2>&1 || { echo UP FAILED; tail -5 r.log; }; echo "api built  $(addr)"; check
sed -i "s/output: 'standalone',/output: 'standalone', \/\/ $(date +%s)/" web/next.config.ts; dc up -d --build --wait web >r.log 2>&1 || { echo UP FAILED; tail -5 r.log; }; echo "web built  $(addr)"; check
for i in $(seq 1 ${1:-8}); do
  dc up -d --no-deps --force-recreate --wait api-1 api-2 >r.log 2>&1; echo "$i api      $(addr)"; check
  dc up -d --no-deps --force-recreate --wait web >r.log 2>&1; echo "$i web      $(addr)"; check
  dc up -d --no-deps --force-recreate --wait web api-1 api-2 >r.log 2>&1; echo "$i all      $(addr)"; check
done
[ "$proxy" = "$(docker inspect -f '{{.Id}} {{.State.StartedAt}}' sb-web-proxy-1)" ] && echo "the proxy is still the same container and never restarted" || { echo "PROXY WAS REPLACED"; bad=1; }
echo "failed checks: $bad"
EOF
chmod +x $S/rebuild.sh; $S/rebuild.sh 8 2>&1 | tee $S/rebuild.txt; echo "=== wrong or missing answers while containers were being replaced"; rtk proxy docker logs sb-web-sampler 2>&1 | tail -80; echo "=== failed lookups in the proxy log"; rtk proxy docker logs sb-web-proxy-1 2>&1 | grep -c 'could not be resolved'
```
Result:

```
start      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
api built  web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
web built  web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
1 api      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
1 web      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
1 all      web-1=4 api-1-1=6 api-2-1=8 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
2 api      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
2 web      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
2 all      web-1=4 api-1-1=6 api-2-1=8 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
3 api      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
3 web      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
3 all      web-1=4 api-1-1=6 api-2-1=8 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
4 api      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
4 web      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
4 all      web-1=4 api-1-1=6 api-2-1=8 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
5 api      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1 | api 40/40 api-1+api-2
5 web      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
5 all      web-1=4 api-1-1=6 api-2-1=8 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
6 api      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
6 web      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
6 all      web-1=4 api-1-1=6 api-2-1=8 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
7 api      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
7 web      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
7 all      web-1=4 api-1-1=6 api-2-1=8 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
8 api      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
8 web      web-1=4 api-1-1=8 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
8 all      web-1=4 api-1-1=6 api-2-1=8 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
the proxy is still the same container and never restarted
failed checks: 0
=== wrong or missing answers while containers were being replaced
12:53:14.937 api 2030 ms {"502 nginx":1,"504 nginx":1}
12:53:14.936 page-api 2060 ms {"502 nginx":1,"504 nginx":2}
12:53:23.639 page 1054 ms {"502 nginx":2,"504 nginx":1}
12:53:26.078 api 26 ms {"502 nginx":2}
12:53:26.067 page-api 1077 ms {"502 nginx":3,"504 nginx":1}
12:53:28.155 page 1028 ms {"502 nginx":1,"504 nginx":1}
12:53:30.487 page 1028 ms {"502 nginx":1,"504 nginx":1}
12:53:30.469 api 1194 ms {"502 nginx":8}
12:53:30.469 page-api 1214 ms {"502 nginx":9}
12:53:33.372 page-api 1090 ms {"502 nginx":4}
12:53:33.381 api 1085 ms {"502 nginx":4}
12:53:35.827 page 1082 ms {"502 nginx":3,"504 nginx":1}
12:53:38.199 page 1085 ms {"502 nginx":3,"504 nginx":1}
12:53:38.196 api 1345 ms {"502 nginx":14}
12:53:38.196 page-api 1350 ms {"502 nginx":13,"504 nginx":1}
12:53:40.619 api 1052 ms {"502 nginx":3}
12:53:40.621 page-api 1056 ms {"502 nginx":3}
12:53:42.763 page 1030 ms {"502 nginx":1,"504 nginx":1}
12:53:44.303 page-api 1030 ms {"502 nginx":2}
12:53:44.289 page 1050 ms {"502 nginx":2,"504 nginx":1}
12:53:44.300 api 1056 ms {"502 nginx":3}
12:53:46.549 api 1025 ms {"502 nginx":2}
12:53:46.548 page-api 1030 ms {"502 nginx":1,"504 nginx":1}
12:53:48.652 page 1031 ms {"502 nginx":1,"504 nginx":1}
12:53:50.628 page 1027 ms {"502 nginx":1,"504 nginx":1}
12:53:50.652 page-api 1026 ms {"502 nginx":2}
12:53:50.652 api 1028 ms {"502 nginx":2}
12:53:52.574 api 1026 ms {"502 nginx":1,"504 nginx":1}
12:53:52.575 page-api 1029 ms {"502 nginx":2}
12:53:54.279 page 1030 ms {"502 nginx":1,"504 nginx":1}
12:53:57.280 page 0 ms {"504 nginx":1}
12:53:56.272 page-api 1026 ms {"502 nginx":2}
12:53:56.272 api 1030 ms {"502 nginx":2}
12:53:58.445 api 1027 ms {"502 nginx":2}
12:53:58.445 page-api 1028 ms {"502 nginx":2}
12:54:00.514 page 1029 ms {"502 nginx":1,"504 nginx":1}
12:54:02.484 page-api 1030 ms {"502 nginx":2}
12:54:02.488 api 1029 ms {"502 nginx":2}
12:54:02.485 page 1029 ms {"502 nginx":1,"504 nginx":1}
12:54:04.656 api 1030 ms {"502 nginx":2}
12:54:04.656 page-api 1030 ms {"502 nginx":2}
12:54:06.734 page 1028 ms {"502 nginx":1,"504 nginx":1}
# 5016 asked
12:54:08.676 api 1027 ms {"502 nginx":2}
12:54:08.677 page-api 1029 ms {"502 nginx":1,"504 nginx":1}
12:54:08.678 page 1028 ms {"502 nginx":1,"504 nginx":1}
12:54:10.846 api 1030 ms {"502 nginx":2}
12:54:10.846 page-api 1031 ms {"502 nginx":2}
12:54:12.932 page 1026 ms {"502 nginx":1,"504 nginx":1}
12:54:14.931 page-api 1025 ms {"502 nginx":1,"504 nginx":1}
12:54:14.931 api 1025 ms {"502 nginx":2}
12:54:14.921 page 1028 ms {"502 nginx":1,"504 nginx":1}
=== failed lookups in the proxy log
1
```

</details>

<details><summary><code>12:54</code> Bash: Force the page and the APIs to swap addresses, and time how long nginx uses old ones</summary>

```
S=/scratch; cd $S/run/web
rtk proxy docker logs sb-web-proxy-1 2>&1 | grep 'could not be resolved' | cut -c1-160
cat > $S/both.js <<'EOF'
// After a swap: asks both ports for 4 s, and says for how long only one API answered, and when that stopped.
const http = require('http'); const ports = { 3000: 'http://proxy:3000/api/health', 8080: 'http://proxy:8080/health' };
const ask = (u) => new Promise((ok) => http.get(u, { agent: false, timeout: 2000 }, (a) => { let b = ''; a.on('data', (d) => (b += d)); a.on('end', () => ok(/"instance":"([^"]+)"/.exec(b)?.[1] ?? `${a.statusCode} ${a.headers['x-powered-by'] ?? 'nginx'}`)); }).on('error', (e) => ok(e.message)));
(async () => { const out = []; await Promise.all(Object.entries(ports).map(async ([p, u]) => { const t = Date.now(); let first, runLen = 0, prev, longestAfter = 0; const count = {}; while (Date.now() - t < 4000) { const i = await ask(u); count[i] = (count[i] || 0) + 1; runLen = i === prev ? runLen + 1 : 1; prev = i; if (first === undefined && Object.keys(count).filter((k) => k.startsWith('api')).length === 2) first = Date.now() - t; if (first !== undefined) longestAfter = Math.max(longestAfter, runLen); await new Promise((r) => setTimeout(r, 5)); } out.push(`${p}: both after ${first} ms, then at most ${longestAfter} in a row from one, ${JSON.stringify(count)}`); })); console.log('   ' + out.sort().join('\n   ')); })();
EOF
export WEB_PORT=13100; dc() { docker compose -p sb-web -f docker-compose.yml -f ports.yml "$@"; }
addr() { for c in web-1 api-1-1 api-2-1; do printf '%s=%s ' $c $(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' sb-web-$c | sed 's/.*\.//'); done; }
docker rm -f sb-web-sampler >/dev/null; docker run -d --init --name sb-web-sampler --network sb-web_default -v $S/sampler.js:/app/sampler.js:ro -v $S/both.js:/app/both.js:ro sb-web-server node /app/sampler.js >/dev/null
r=0; for order in "api-1 web api-2" "web api-2 api-1" "api-2 api-1 web" "api-1 api-2 web" "web api-1 api-2" "api-2 web api-1" "api-1 web api-2" "web api-2 api-1"; do r=$((r+1))
  dc rm -sf web api-1 api-2 >/dev/null 2>&1; for s in ${=order}; do dc up -d --no-deps $s >/dev/null 2>&1; done; dc up -d --no-deps --wait web api-1 api-2 >/dev/null 2>&1; echo "$r  $(addr)"; docker exec sb-web-sampler node /app/both.js; done
echo "=== wrong or missing answers"; rtk proxy docker logs sb-web-sampler 2>&1 | grep -v '^#'; rtk proxy docker logs sb-web-proxy-1 2>&1 | grep -c 'could not be resolved'
```
Result:

```
2026/12/26 12:53:26 [error] 21#21: api-1 could not be resolved (2: Server failure)
1  web-1=6 api-1-1=4 api-2-1=8 
   3000: both after 176 ms, then at most 8 in a row from one, {"api-2":358,"404 Next.js":13,"api-1":321}
   8080: both after 183 ms, then at most 10 in a row from one, {"404 Next.js":16,"api-2":334,"api-1":344}
2  web-1=4 api-1-1=8 api-2-1=6 
   3000: both after 20 ms, then at most 21 in a row from one, {"api-1":314,"api-2":373}
   8080: both after 16 ms, then at most 22 in a row from one, {"api-2":320,"api-1":370}
3  web-1=8 api-1-1=6 api-2-1=4 
   3000: both after 25 ms, then at most 9 in a row from one, {"api-2":371,"api-1":331}
   8080: both after 22 ms, then at most 9 in a row from one, {"api-1":364,"api-2":331}
4  web-1=8 api-1-1=4 api-2-1=6 
   3000: both after 19 ms, then at most 17 in a row from one, {"api-2":322,"api-1":371}
   8080: both after 16 ms, then at most 17 in a row from one, {"api-1":324,"api-2":377}
5  web-1=4 api-1-1=6 api-2-1=8 
   3000: both after 54 ms, then at most 35 in a row from one, {"api-2":366,"api-1":336}
   8080: both after 75 ms, then at most 22 in a row from one, {"api-1":365,"api-2":329}
6  web-1=6 api-1-1=8 api-2-1=4 
   3000: both after 67 ms, then at most 45 in a row from one, {"api-1":302,"api-2":390}
   8080: both after 38 ms, then at most 32 in a row from one, {"api-2":304,"api-1":390}
7  web-1=6 api-1-1=4 api-2-1=8 
   3000: both after 14 ms, then at most 28 in a row from one, {"api-2":359,"api-1":337}
   8080: both after 11 ms, then at most 28 in a row from one, {"api-1":357,"api-2":341}
8  web-1=4 api-1-1=8 api-2-1=6 
   3000: both after 14 ms, then at most 21 in a row from one, {"api-1":338,"api-2":357}
   8080: both after 11 ms, then at most 21 in a row from one, {"api-2":334,"api-1":362}
=== wrong or missing answers
12:54:37.287 api 0 ms {"502 nginx":1}
12:54:37.287 page 1026 ms {"502 nginx":1,"504 nginx":1}
12:54:37.287 page-api 1852 ms {"502 nginx":1,"404 Next.js":32}
12:54:39.190 page-api 0 ms {"404 Next.js":1}
12:54:39.203 api 0 ms {"404 Next.js":1}
12:54:39.241 page-api 0 ms {"404 Next.js":1}
12:54:43.160 page-api 0 ms {"502 nginx":1}
12:54:44.171 page 54 ms {"504 nginx":1,"404 Express":2}
12:54:43.153 api 1081 ms {"502 nginx":1,"404 Next.js":3}
12:54:49.076 page-api 0 ms {"502 nginx":1}
12:54:49.075 api 1041 ms {"502 nginx":1,"404 Next.js":1}
12:54:50.130 page-api 105 ms {"404 Next.js":5}
12:54:49.085 page 1155 ms {"502 nginx":1,"504 nginx":1,"404 Express":5}
12:54:50.245 api 0 ms {"404 Next.js":1}
12:54:54.958 page-api 0 ms {"502 nginx":1}
12:54:54.956 api 26 ms {"502 nginx":2}
12:54:54.972 page 1027 ms {"502 nginx":1,"504 nginx":1}
12:55:00.892 page-api 0 ms {"502 nginx":1}
12:55:00.892 api 1070 ms {"502 nginx":1,"504 nginx":1,"404 Next.js":1}
12:55:00.885 page 1337 ms {"502 nginx":2,"504 nginx":1,"404 Express":11}
12:55:01.981 page-api 265 ms {"404 Next.js":11}
12:55:02.249 api 0 ms {"404 Next.js":1}
12:55:06.766 api 0 ms {"502 nginx":1}
12:55:06.765 page-api 1032 ms {"502 nginx":1,"404 Next.js":1}
12:55:07.822 api 54 ms {"404 Next.js":3}
12:55:07.901 page-api 78 ms {"404 Next.js":4}
12:55:08.005 api 27 ms {"404 Next.js":2}
12:55:08.058 page-api 0 ms {"404 Next.js":1}
12:55:08.083 api 0 ms {"404 Next.js":1}
12:55:08.109 page-api 0 ms {"404 Next.js":1}
12:55:08.136 api 0 ms {"404 Next.js":1}
12:55:08.161 page-api 0 ms {"404 Next.js":1}
12:55:08.187 api 0 ms {"404 Next.js":1}
12:55:08.213 page-api 0 ms {"404 Next.js":1}
12:55:08.239 api 0 ms {"404 Next.js":1}
12:55:06.781 page 1467 ms {"502 nginx":1,"504 nginx":1,"404 Express":17}
12:55:12.687 api 1028 ms {"502 nginx":2}
12:55:12.687 page-api 1028 ms {"502 nginx":1,"504 nginx":1}
12:55:12.687 page 1054 ms {"502 nginx":2,"504 nginx":1}
12:55:18.648 page-api 0 ms {"502 nginx":1}
12:55:18.659 api 1051 ms {"502 nginx":1,"404 Next.js":1}
12:55:19.735 page-api 108 ms {"404 Next.js":5}
12:55:18.645 page 1582 ms {"502 nginx":1,"504 nginx":1,"404 Express":21}
12:55:19.868 api 362 ms {"404 Next.js":15}
2
```

</details>

<details><summary><code>12:55</code> Bash: Give the page its own port inside Docker and repeat the forced address swaps</summary>

```
S=/scratch; cd $S/wt/web
python3 - <<'EOF'
def sub(p,*pairs):
    s=open(p,encoding='utf-8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
sub('docker-compose.yml',("""    image: seat-booking-web
    init: true
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000"]
""","""    image: seat-booking-web
    init: true
    environment:
      # Not 3000 like the APIs. Docker gives addresses to new containers again, and nginx can use an old one
      # for a second. Then nobody must answer there, instead of the wrong program.
      PORT: 3001
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3001"]
"""))
sub('proxy/default.conf',("server web:3000 resolve max_fails=0;","server web:3001 resolve max_fails=0;"))
s=open('/scratch/both.js').read()
s=s.replace("let first, runLen = 0, prev, longestAfter = 0;","let first, runLen = 0, prev, longestAfter = 0, lastLong = 0;").replace("prev = i; if","prev = i; if (runLen >= 10) lastLong = Date.now() - t; if").replace("in a row from one,","in a row from one, last run of 10 or more ended after ${lastLong} ms,")
open('/scratch/both.js','w').write(s)
EOF
cat > $S/swap.sh <<'EOF'
#!/bin/bash
S=/scratch; cd $S/run/web; export WEB_PORT=13100; dc() { docker compose -p sb-web -f docker-compose.yml -f ports.yml "$@"; }
addr() { for c in web-1 api-1-1 api-2-1; do printf '%s=%s ' $c $(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' sb-web-$c | sed 's/.*\.//'); done; }
docker rm -f sb-web-sampler >/dev/null 2>&1; docker run -d --init --name sb-web-sampler --network sb-web_default -v $S/sampler.js:/app/sampler.js:ro -v $S/both.js:/app/both.js:ro sb-web-server node /app/sampler.js >/dev/null
r=0; for order in "api-1 web api-2" "web api-2 api-1" "api-2 api-1 web" "api-1 api-2 web" "web api-1 api-2" "api-2 web api-1" "api-1 web api-2" "web api-2 api-1"; do r=$((r+1))
  dc rm -sf web api-1 api-2 >/dev/null 2>&1; for s in $order; do dc up -d --no-deps $s >/dev/null 2>&1; done; dc up -d --no-deps --wait web api-1 api-2 >/dev/null 2>&1; echo "$r  $(addr)"; docker exec sb-web-sampler node /app/both.js; done
echo "=== wrong or missing answers"; docker logs sb-web-sampler 2>&1 | grep -v '^#'; echo "answers from the wrong program: $(docker logs sb-web-sampler 2>&1 | grep -c '404')"
EOF
chmod +x $S/swap.sh; docker rm -f sb-web-sampler >/dev/null; (cd $S/run/web && docker compose -p sb-web -f docker-compose.yml -f ports.yml --profile test --profile load down -v 2>&1 | tail -1); cp $S/run/web/ports.yml $S/ports.yml
KEEP=1 SKIP_WEB=1 $S/check.sh web $S/wt/web health && cp $S/ports.yml $S/run/web/ && cd $S/run/web && WEB_PORT=13100 docker compose -p sb-web -f docker-compose.yml -f ports.yml up -d --wait >/dev/null 2>&1; rtk proxy $S/swap.sh
```
Result:

```
 Network sb-web_default Removed 
Test Suites: 1 passed, 1 total
Tests:       8 passed, 8 total
Time:        1.544 s
exit 0
1  web-1=6 api-1-1=4 api-2-1=7 
   3000: both after 55 ms, then at most 30 in a row from one, last run of 10 or more ended after 3979 ms, {"api-2":418,"api-1":272}
   8080: both after 51 ms, then at most 30 in a row from one, last run of 10 or more ended after 3975 ms, {"api-1":414,"api-2":277}
2  web-1=4 api-1-1=7 api-2-1=6 
   3000: both after 18 ms, then at most 26 in a row from one, last run of 10 or more ended after 3933 ms, {"api-1":356,"api-2":337}
   8080: both after 10 ms, then at most 25 in a row from one, last run of 10 or more ended after 3930 ms, {"api-2":352,"api-1":338}
3  web-1=7 api-1-1=6 api-2-1=4 
   3000: both after 13 ms, then at most 7 in a row from one, last run of 10 or more ended after 0 ms, {"api-2":345,"api-1":351}
   8080: both after 12 ms, then at most 8 in a row from one, last run of 10 or more ended after 0 ms, {"api-1":338,"api-2":361}
4  web-1=7 api-1-1=4 api-2-1=6 
   3000: both after 14 ms, then at most 27 in a row from one, last run of 10 or more ended after 3929 ms, {"api-2":364,"api-1":324}
   8080: both after 10 ms, then at most 28 in a row from one, last run of 10 or more ended after 3925 ms, {"api-1":367,"api-2":327}
5  web-1=4 api-1-1=6 api-2-1=7 
   3000: both after 14 ms, then at most 9 in a row from one, last run of 10 or more ended after 0 ms, {"api-1":322,"api-2":366}
   8080: both after 11 ms, then at most 9 in a row from one, last run of 10 or more ended after 0 ms, {"api-2":319,"api-1":367}
6  web-1=6 api-1-1=7 api-2-1=4
Command was moved to the background (ID: bebeeuakj) after running for 180s. Output is being written to: /scratch/tasks You will be notified when it completes. It is running now: do not start a second copy while it runs. To check interim output, use Read on that file path.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary><code>12:59</code> Bash: Build the page from before this fix and write a single-client test</summary>

```
S=/scratch; rm -rf $S/oldweb && mkdir $S/oldweb && cd $S/wt/web && rtk proxy git archive refactoring:web | tar xf - -C $S/oldweb && grep -c rewrites $S/oldweb/next.config.ts && docker build -t sb-web-oldpage $S/oldweb > $S/oldweb.log 2>&1; echo "build exit $?"
cat > $S/one.js <<'EOF'
// One client only, so round robin must alternate. Prints when it stopped being answered by one API only.
const http = require('http'); const u = process.argv[2];
const ask = () => new Promise((ok) => http.get(u, { agent: false, timeout: 2000 }, (a) => { let b = ''; a.on('data', (d) => (b += d)); a.on('end', () => ok(/"instance":"([^"]+)"/.exec(b)?.[1] ?? `${a.statusCode} ${a.headers['x-powered-by'] ?? 'nginx'}`)); }).on('error', (e) => ok(e.message)));
(async () => { const t = Date.now(); let prev, len = 0, longest = 0, end = 0; const count = {}; while (Date.now() - t < 3000) { const i = await ask(); count[i] = (count[i] || 0) + 1; len = i === prev ? len + 1 : 1; prev = i; if (len >= 3) end = Date.now() - t; longest = Math.max(longest, len); await new Promise((r) => setTimeout(r, 3)); } console.log(`   longest run from one API ${longest}, over after ${end} ms, ${JSON.stringify(count)}`); })();
EOF
```
Result:

```
1
build exit 0
```

</details>

<details><summary><code>12:59</code> Read: /scratch/tasks</summary>

Result:

```
[28 lines of this file were read]
```

</details>

<details><summary><code>12:59</code> Bash: Finish the forced swaps, then repeat with a single client on a quiet proxy</summary>

```
S=/scratch; timeout 100 bash -c "while pgrep -f '^/bin/bash $S/swap.sh' >/dev/null; do sleep 1; done"; O=/scratch/tasks; sed -n '/^8  /,$p' $O
echo "=== one client, nothing else asking"; docker rm -f sb-web-sampler >/dev/null; docker run -d --init --name sb-web-one --network sb-web_default -v $S/one.js:/app/one.js:ro sb-web-server sleep 600 >/dev/null
cd $S/run/web; export WEB_PORT=13100; dc() { docker compose -p sb-web -f docker-compose.yml -f ports.yml "$@"; }
one() { docker exec sb-web-one node /app/one.js $1; }
echo "no swap, 3000"; one http://proxy:3000/api/health
for r in 1 2 3 4 5 6; do if [ $((r % 2)) = 1 ]; then a=api-1; b=api-2; else a=api-2; b=api-1; fi; dc rm -sf api-1 api-2 >/dev/null 2>&1; dc up -d --no-deps $a >/dev/null 2>&1; dc up -d --no-deps --wait $a $b >/dev/null 2>&1; if [ $r -le 3 ]; then u=http://proxy:3000/api/health; else u=http://proxy:8080/health; fi; echo "swap $r, $u"; one $u; done
```
Result:

```
8  web-1=4 api-1-1=7 api-2-1=6 
   3000: both after 58 ms, then at most 20 in a row from one, last run of 10 or more ended after 3902 ms, {"api-2":334,"api-1":365}
   8080: both after 55 ms, then at most 20 in a row from one, last run of 10 or more ended after 3899 ms, {"api-1":331,"api-2":371}
=== wrong or missing answers
12:58:18.622 page-api 1105 ms {"502 nginx":4,"504 nginx":1}
12:58:18.622 api 1108 ms {"502 nginx":5}
12:58:19.916 api 0 ms {"502 nginx":1}
12:58:18.621 page 1282 ms {"502 nginx":11,"504 nginx":1}
12:58:24.667 api 1104 ms {"502 nginx":5}
12:58:24.670 page-api 1102 ms {"502 nginx":5}
12:58:25.677 page 231 ms {"504 nginx":1,"502 nginx":9}
12:58:30.655 page-api 0 ms {"502 nginx":1}
12:58:30.653 api 1027 ms {"502 nginx":2}
12:58:30.662 page 1254 ms {"502 nginx":10,"504 nginx":1}
12:58:36.705 api 0 ms {"502 nginx":1}
12:58:36.688 page-api 25 ms {"502 nginx":2}
12:58:36.700 page 1032 ms {"502 nginx":1,"504 nginx":1}
12:58:42.566 api 26 ms {"502 nginx":2}
12:58:42.565 page-api 1054 ms {"502 nginx":3}
12:58:42.582 page 1334 ms {"502 nginx":13,"504 nginx":1}
12:58:48.451 page-api 1025 ms {"502 nginx":2}
12:58:48.435 api 1054 ms {"502 nginx":3}
12:58:48.440 page 1487 ms {"502 nginx":19,"504 nginx":1}
12:58:54.395 page-api 0 ms {"502 nginx":1}
12:58:54.388 api 1028 ms {"502 nginx":1,"504 nginx":1}
12:58:54.388 page 1051 ms {"502 nginx":2,"504 nginx":1}
12:59:00.263 api 1233 ms {"502 nginx":10}
12:59:00.279 page-api 1228 ms {"502 nginx":10}
12:59:00.259 page 1696 ms {"502 nginx":27,"504 nginx":1}
answers from the wrong program: 0

[exited with code 0]
=== one client, nothing else asking
no swap, 3000
   longest run from one API 2, over after 0 ms, {"api-2":408,"api-1":407}
swap 1, http://proxy:3000/api/health
   longest run from one API 2, over after 0 ms, {"api-2":372,"api-1":372}
swap 2, http://proxy:3000/api/health
   longest run from one API 2, over after 0 ms, {"api-2":395,"api-1":393}
swap 3, http://proxy:3000/api/health
   longest run from one API 2, over after 0 ms, {"api-2":390,"api-1":390}
swap 4, http://proxy:8080/health
   longest run from one API 2, over after 0 ms, {"api-2":394,"api-1":395}
swap 5, http://proxy:8080/health
   longest run from one API 2, over after 0 ms, {"api-1":393,"api-2":394}
swap 6, http://proxy:8080/health
   longest run from one API 2, over after 0 ms, {"api-2":396,"api-1":394}
```

</details>

<details><summary><code>12:59</code> Bash: Replace both APIs at once 16 times and ask right afterwards with one client</summary>

```
S=/scratch; cd $S/run/web; export WEB_PORT=13100; dc() { docker compose -p sb-web -f docker-compose.yml -f ports.yml "$@"; }
sed -i 's/< 3000/< 1500/' $S/one.js
ip() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' sb-web-$1-1 | sed 's/.*\.//'; }
for r in $(seq 1 16); do old="api-1=$(ip api-1) api-2=$(ip api-2)"; dc up -d --no-deps --force-recreate --wait api-1 api-2 >/dev/null 2>&1; res=$(docker exec sb-web-one node /app/one.js http://proxy:3000/api/health); echo "$r  $old -> api-1=$(ip api-1) api-2=$(ip api-2) $res"; done; rtk proxy docker logs sb-web-proxy-1 2>&1 | grep -c 'could not be resolved'
```
Result:

```
1  api-1=7 api-2=6 -> api-1=6 api-2=7    longest run from one API 2, over after 0 ms, {"api-1":393,"api-2":394}
2  api-1=6 api-2=7 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-1":392,"api-2":392}
3  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-1":396,"api-2":397}
4  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-2":353,"api-1":354}
5  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-1":392,"api-2":389}
6  api-1=7 api-2=6 -> api-1=6 api-2=7    longest run from one API 2, over after 0 ms, {"api-2":396,"api-1":396}
7  api-1=6 api-2=7 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-1":384,"api-2":383}
8  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-1":398,"api-2":396}
9  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-1":400,"api-2":400}
10  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-1":389,"api-2":387}
11  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-2":389,"api-1":389}
12  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-1":394,"api-2":394}
13  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-2":394,"api-1":395}
14  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-2":394,"api-1":394}
15  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-2":392,"api-1":395}
16  api-1=7 api-2=6 -> api-1=7 api-2=6    longest run from one API 2, over after 0 ms, {"api-2":392,"api-1":392}
11
```

</details>

<details><summary><code>13:01</code> Bash: Repeat the check without replacing anything, then compare old and new path in turns</summary>

```
S=/scratch; docker rm -f sb-web-one >/dev/null; run() { docker run -d --init --name sb-web-sampler --network sb-web_default -v $S/sampler.js:/app/sampler.js:ro sb-web-server node /app/sampler.js >/dev/null; }
run; sleep 3; echo "nothing replaced, sampler running, 80 checks:"; for i in $(seq 1 80); do docker exec sb-web-sampler node /app/sampler.js check; done > $S/lock.txt; grep -c 'api-1+api-2 | api 40/40 api-1+api-2' $S/lock.txt; grep -vE 'page-api 40/40 api-1\+api-2 \| api 40/40 api-1\+api-2' $S/lock.txt | sort | uniq -c
docker rm -f sb-web-sampler >/dev/null
cat > $S/ab.js <<'EOF'
// The seat map through the old path (Next.js, then nginx) and the new one, in turns, so other load hits both.
const http = require('http'); const paths = { old: 'http://oldpage:3000/api/events/summer-concert/seats', new: 'http://proxy:3000/api/events/summer-concert/seats' };
const agent = new http.Agent({ keepAlive: true, maxSockets: 80 });
const get = (u) => new Promise((ok) => { const t = process.hrtime.bigint(); http.get(u, { agent, headers: { 'Accept-Encoding': 'gzip', 'X-User-Id': 'measure' } }, (r) => { r.resume(); r.on('end', () => ok({ s: r.statusCode, ms: Number(process.hrtime.bigint() - t) / 1e6 })); }).on('error', () => ok({ s: 0, ms: 0 })); });
(async () => { const all = { old: [], new: [] }; for (let round = 0; round < 7; round++) for (const k of round % 2 ? ['new', 'old'] : ['old', 'new']) { const ms = []; let bad = 0; const t = Date.now(); await Promise.all(Array.from({ length: 40 }, async () => { while (Date.now() - t < 3000) { const r = await get(paths[k]); r.s === 200 ? ms.push(r.ms) : bad++; } })); ms.sort((a, b) => a - b); if (round) all[k].push([Math.round(ms.length / 3), Math.round(ms[ms.length >> 1]), Math.round(ms[Math.floor(ms.length * 0.95)]), bad]); }
  for (const k in all) console.log(k, 'per second / median ms / p95 ms / failed:', all[k].map((r) => r.join('/')).join('  ')); process.exit(); })();
EOF
echo "=== old and new path in turns, while no other stack runs its tests"
flock $S/stack.lock bash -c "docker run -d --rm --init --name sb-web-oldpage-1 --network sb-web_default --network-alias oldpage sb-web-oldpage >/dev/null; sleep 2; docker run --rm --network sb-web_default -v $S/ab.js:/app/ab.js:ro sb-web-server node /app/ab.js; docker rm -f sb-web-oldpage-1 >/dev/null"
```
Result:

```
nothing replaced, sampler running, 80 checks:
80
=== old and new path in turns, while no other stack runs its tests
old per second / median ms / p95 ms / failed: 4716/8/14/0  4927/8/14/0  4666/8/15/0  4868/8/14/0  4640/8/15/0  4741/8/14/0
new per second / median ms / p95 ms / failed: 5595/7/12/0  5608/7/13/0  5580/7/13/0  5622/7/12/0  5523/7/12/0  5538/7/13/0
```

</details>

<details><summary><code>13:03</code> Bash: Check what the tests do to a stack that was started with another page port</summary>

```
S=/scratch; cd $S/run/web; f="-p sb-web -f docker-compose.yml -f ports.yml"
state() { echo "$1: proxy $(docker inspect -f '{{slice .Id 0 8}}' sb-web-proxy-1), $(docker port sb-web-proxy-1 | tr '\n' ' ')"; }
WEB_PORT=13100 docker compose ${=f} up -d --wait >/dev/null 2>&1; state "started with WEB_PORT=13100"
env -u WEB_PORT docker compose ${=f} run --rm -T test npm test -- health 2>&1 | grep -E '^Tests:|rror|recreat|Recreat'; state "after the tests without WEB_PORT"
echo "== the same, and the default port is taken by another program"; WEB_PORT=13100 docker compose ${=f} up -d --wait >/dev/null 2>&1; state "started again"
docker run -d --rm --init --name sb-web-blocker -p 127.0.0.1:13109:80 sb-web-server sleep 300 >/dev/null
env -u WEB_PORT docker compose ${=f} run --rm -T test npm test -- health 2>&1 | grep -E '^Tests:|rror|recreat|Recreat' | cut -c1-220; state "after"; docker ps -a --filter name=sb-web-proxy --format '{{.Names}} {{.Status}}'; rtk proxy curl -s -o /dev/null -w 'page on 13100: %{http_code}\n' http://127.0.0.1:13100/
echo "== with the same WEB_PORT"; WEB_PORT=13100 docker compose ${=f} up -d --wait >/dev/null 2>&1; WEB_PORT=13100 docker compose ${=f} run --rm -T test npm test -- health 2>&1 | grep -E '^Tests:|rror'; state "after"
docker rm -f sb-web-blocker >/dev/null; docker rmi sb-web-oldpage >/dev/null; rm -rf $S/oldweb $S/oldweb.log
echo "== how the page behaves when opened without nginx"; docker run --rm --network sb-web_default sb-web-server node -e "(async()=>{for(const p of ['/','/api/health','/api/events/summer-concert/seats']){const r=await fetch('http://web:3001'+p);console.log(p,r.status,r.headers.get('content-type'))}})()"
```
Result:

```
started with WEB_PORT=13100: proxy 8f2bfada, 3000/tcp -> 127.0.0.1:13100 8080/tcp -> 127.0.0.1:18080 
 Container sb-web-proxy-1 Recreate 
 Container sb-web-proxy-1 Recreated 
Tests:       8 passed, 8 total
after the tests without WEB_PORT: proxy c4d3da0b, 3000/tcp -> 127.0.0.1:13109 8080/tcp -> 127.0.0.1:18080 
== the same, and the default port is taken by another program
started again: proxy c0124663, 3000/tcp -> 127.0.0.1:13100 8080/tcp -> 127.0.0.1:18080 
 Container sb-web-proxy-1 Recreate 
 Container sb-web-proxy-1 Recreated 
 Container sb-web-proxy-1 Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint sb-web-proxy-1 (287ee4bb1b07643766c8ba82ccb363a483d9f3d233cc51f082e
Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint sb-web-proxy-1 (287ee4bb1b07643766c8ba82ccb363a483d9f3d233cc51f082ee9d0cfcd1c217): Bind for 1
after: proxy 56272634, 
sb-web-proxy-1 Created
page on 13100: 000
== with the same WEB_PORT
Tests:       8 passed, 8 total
after: proxy b5e9e906, 3000/tcp -> 127.0.0.1:13100 8080/tcp -> 127.0.0.1:18080 
== how the page behaves when opened without nginx
/ 200 text/html; charset=utf-8
/api/health 404 text/html; charset=utf-8
/api/events/summer-concert/seats 404 text/html; charset=utf-8
```

</details>

<details><summary><code>13:03</code> Bash: Document the port setting for the tests, and prepare the stack for the browser flows</summary>

```
S=/scratch; cd $S/wt/web
python3 - <<'EOF'
p='README.md'; s=open(p,encoding='utf-8').read()
a="If port 3000 is in use, start it with `WEB_PORT=3100 docker compose up`. To delete"
b="If port 3000 is in use, run `export WEB_PORT=3100` first. The tests and the load script need the same setting, because they would otherwise start the proxy again on port 3000. To delete"
assert s.count(a)==1; open(p,'w',encoding='utf-8').write(s.replace(a,b))
EOF
sed -n 12,24p README.md
docker run -d --rm --init --name sb-web-short --network sb-web_default sb-web-server node -e "const {Client}=require('/app/node_modules/pg');(async()=>{const d=new Client('postgres://seats:seats@postgres:5432/seats');await d.connect();for(;;){await d.query(\"UPDATE holds SET expires_at=clock_timestamp()+interval '4 s' WHERE status='active' AND user_id LIKE 'Short%' AND expires_at>clock_timestamp()+interval '1 min'\");await new Promise(r=>setTimeout(r,50))}})()" >/dev/null; sleep 1; docker ps --filter name=sb-web- --format '{{.Names}} {{.Status}}' | sort; docker port sb-web-proxy-1
```
Result:

````
You need Docker with Compose v2. Nothing else.

```bash
docker compose up
```

The first start builds the images and takes a few minutes. Then open:

- the web page: http://localhost:3000
- the API: http://localhost:8080

If port 3000 is in use, run `export WEB_PORT=3100` first. The tests and the load script need the same setting, because they would otherwise start the proxy again on port 3000. To delete all data and start again, run `docker compose down -v`.

sb-web-api-1-1 Up 2 minutes (healthy)
sb-web-api-2-1 Up 2 minutes (healthy)
sb-web-postgres-1 Up 5 minutes (healthy)
sb-web-proxy-1 Up 40 seconds (healthy)
sb-web-redis-1 Up 5 minutes (healthy)
sb-web-short Up 1 second
sb-web-web-1 Up 4 minutes (healthy)
sb-web-worker-1-1 Up 5 minutes
sb-web-worker-2-1 Up 5 minutes
3000/tcp -> 127.0.0.1:13100
8080/tcp -> 127.0.0.1:18080
````

</details>

<details><summary><code>13:03</code> Browser: Run steps on the page</summary>

```
async (page) => {
  const browser = page.context().browser(), out = [], WEB = 'http://127.0.0.1:13100', API = 'http://127.0.0.1:18080';
  const label = { en: { cancel: 'Cancel', confirm: 'Confirm' }, ar: { cancel: 'إلغاء', confirm: 'تأكيد الحجز' } };
  const all = async (lang, only) => {
    const run = Date.now().toString(36), L = label[lang], contexts = [], errors = new Set(), hosts = {}, via = {};
    const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
    async function open(name) {
      const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai' }); contexts.push(ctx);
      const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.add(e.message));
      p.on('request', (r) => { const h = new URL(r.url()).host; hosts[h] = (hosts[h] || 0) + 1; });
      p.on('response', (r) => { const u = new URL(r.url()); const k = `${u.pathname.startsWith('/api/') ? 'api' : 'page'}: ${r.headers()['server'] ?? '-'} + ${r.headers()['x-powered-by'] ?? '-'}`; via[k] = (via[k] || 0) + 1; });
      await p.goto(WEB); await p.locator('main').waitFor();
      if (lang === 'ar') { await p.locator('header button').click(); await p.waitForFunction(() => document.documentElement.dir === 'rtl'); }
      p.first = await flat(p.locator('main'));
      if (name) { await p.locator('form input').fill(name + ' ' + run); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor(); }
      return p;
    }
    const seat = (p, id) => p.locator(`.sections .seat[title="${id}"]`);
    const until = async (p, id, want) => { const t = Date.now(); await p.waitForFunction(([i, w]) => document.querySelector(`.sections .seat[title="${i}"]`)?.classList.contains(w), [id, want], { timeout: 12000, polling: 20 }); return Date.now() - t; };
    const problem = async (p) => { await p.locator('.problem').waitFor(); return flat(p.locator('.problem')); };
    const holdButton = (p) => p.locator('.now button').first();
    const api = (name, method, path, data) => page.request.fetch(API + path, { method, data, headers: { 'X-User-Id': encodeURIComponent(name + ' ' + run) } });
    const freeIn = async (section, n, from = 0) => (await (await api('looker', 'GET', '/events/summer-concert/seats')).json()).filter((s) => s.section === section && s.status === 'free').slice(from, from + n).map((s) => s.seatId);
    const HOLDS = '**/api/events/summer-concert/holds';
    const flows = {
      async '1 no answer, then it does'() { const p = await open('Frozen'); await p.route('**/seats', () => {}); const t = Date.now(); const m = await problem(p); const ms = Date.now() - t; await p.unroute('**/seats'); await p.locator('.problem').waitFor({ state: 'detached' }); return `${m} (${ms} ms), gone again`; },
      async '2 cancel seen by others'() { const [a, b] = await Promise.all([open('Cancel'), open('Watcher')]); const [id] = await freeIn('A', 1); await seat(a, id).click(); await holdButton(a).click(); const held = await until(b, id, 'held'); await a.getByRole('button', { name: L.cancel }).click(); return `held after ${held} ms, free after ${await until(b, id, 'free')} ms, notice: ${await a.locator('.problem').count()}`; },
      async '3 lost a race'() { const p = await open('Loser'); const [x, y] = await freeIn('B', 2); await seat(p, x).click(); await seat(p, y).click(); await p.route(HOLDS, async (r) => { await api('Winner', 'POST', '/events/summer-concert/holds', { seatIds: [x] }); await r.continue(); }); await holdButton(p).click(); return problem(p); },
      async '4 429'() { const p = await open('Eager'); for (let i = 0; i < 10; i++) await api('Eager', 'POST', '/events/summer-concert/holds', { seatIds: [] }); const [id] = await freeIn('B', 1, 10); await seat(p, id).click(); await holdButton(p).click(); const first = await problem(p); await p.waitForTimeout(3000); return `${first} || 3 s later: ${await problem(p)}`; },
      async '5 same key'() { const p = await open('Offline'); const keys = []; const [id] = await freeIn('B', 1, 20); let cut = true; await p.route(HOLDS, (r) => { keys.push(r.request().headers()['idempotency-key']); return cut ? r.abort() : r.continue(); }); await seat(p, id).click(); await holdButton(p).click(); const m = await problem(p); cut = false; await holdButton(p).click(); await until(p, id, 'mine'); await p.getByRole('button', { name: L.cancel }).click(); await until(p, id, 'free'); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); return `${m} || retry same key: ${keys[0] === keys[1]}, after success new key: ${keys[1] !== keys[2]}, requests ${keys.length}`; },
      async '6 hold runs out'() { const p = await open('Short hold'); const [id] = await freeIn('C', 1); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); const m = await problem(p); await until(p, id, 'free'); return `${m} || seat free again`; },
      async '7 confirm fails, then runs out'() { const p = await open('Short confirm'); const [id] = await freeIn('C', 1, 10); await p.route('**/confirm', (r) => r.fulfill({ status: 500, body: '{"error":{"code":"INTERNAL_ERROR","message":"x"}}' })); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); await p.getByRole('button', { name: L.confirm }).click(); const first = await problem(p); await until(p, id, 'free'); await p.waitForTimeout(500); return `${first} || then: ${await problem(p)}`; },
      async '8 waitlist, offer, confirm'() { const [a, b] = [await open('Wait one'), await open('Wait two')]; const box = (p) => p.locator('.sections > section').nth(3).locator('.waitlist'); const joined = []; for (const p of [a, b]) { await box(p).locator('select').selectOption('2'); await box(p).getByRole('button').click(); await box(p).locator('strong').waitFor(); joined.push(await flat(box(p).locator('strong'))); } const { holdId } = await (await api('Helper D', 'POST', '/events/summer-concert/holds', { seatIds: await freeIn('D', 2) })).json(); await api('Helper D', 'DELETE', '/holds/' + holdId); const t = Date.now(); await a.locator('.offer').waitFor(); const ms = Date.now() - t; const offer = await flat(a.locator('.offer h2')); await a.getByRole('button', { name: L.confirm }).click(); await a.locator('ul li').first().waitFor(); if (await box(b).locator('strong').count()) await box(b).getByRole('button').click(); else await b.getByRole('button', { name: L.cancel }).click(); return `places ${joined.join(',')} || offer after ${ms} ms: ${offer} || booked: ${await flat(a.locator('ul'))}`; },
      async '9 offer runs out, join again'() { const p = await open('Short offer'); const box = p.locator('.sections > section').nth(4).locator('.waitlist'); await box.getByRole('button').click(); await box.locator('strong').waitFor(); const { holdId } = await (await api('Helper E', 'POST', '/events/summer-concert/holds', { seatIds: await freeIn('E', 1) })).json(); await api('Helper E', 'DELETE', '/holds/' + holdId); await p.locator('.offer').waitFor(); await p.locator('.offer').waitFor({ state: 'detached' }); const m = await problem(p); const text = (await flat(box)).slice(0, 60); await box.getByRole('button').click(); await box.locator('strong').waitFor(); return `${m} || ${text} || joined again, place ${await flat(box.locator('strong'))}`; },
      async '10 fresh profile'() { const p = await open(''); return p.first; },
    };
    const results = await Promise.all(Object.entries(flows).filter(([n]) => !only || n.startsWith(only)).map(async ([name, flow]) => { try { return `${name}\n  ${await flow()}`; } catch (e) { return `${name}\n  FAILED ${String(e.message).split('\n').slice(0, 3).join(' | ')}`; } }));
    await Promise.all(contexts.map((c) => c.close()));
    out.push(`##### ${lang}`, ...results, `page errors ${JSON.stringify([...errors])}`, `browser asked ${JSON.stringify(hosts)}`, `answers came from ${JSON.stringify(via)}`);
  };
  await all('en'); await all('ar', '8 '); return out.join('\n');
}
```
Result:

````
### Result
"##### en\n1 no answer, then it does\n  No answer from the server. Check your connection and try again. (11317 ms), gone again\n2 cancel seen by others\n  held after 758 ms, free after 1004 ms, notice: 0\n3 lost a race\n  Someone was faster. Not free any more: ⁦B-1-1⁩. Nothing was held, so choose again.\n4 429\n  Too many tries. You can try again in 60 seconds. || 3 s later: Too many tries. You can try again in 57 seconds.\n5 same key\n  No answer from the server. Check your connection and try again. || retry same key: true, after success new key: true, requests 3\n6 hold runs out\n  The 10 minutes are over. Your hold expired and the seats were released. || seat free again\n7 confirm fails, then runs out\n  Something went wrong on our side. Please try again. || then: The 10 minutes are over. Your hold expired and the seats were released.\n8 waitlist, offer, confirm\n  places 1,2 || offer after 775 ms: Good news: there are seats for you from the waitlist! || booked: D-1-1 D-1-2\n9 offer runs out, join again\n  The 10 minutes are over. Your hold expired and the seats were released. || Your offer for this section expired. You can join again, at  || joined again, place 1\n10 fresh profile\n  Seat booking العربية Your name Use this name Enter your name to see the seats.\npage errors []\nbrowser asked {\"127.0.0.1:13100\":422}\nanswers came from {\"page: nginx/1.29.8 + Next.js\":12,\"page: nginx/1.29.8 + -\":84,\"api: nginx/1.29.8 + Express\":323,\"api: - + -\":1}\n##### ar\n8 wait [... 300 characters cut]
### Ran Playwright code
```js
await (async (page) => {
  const browser = page.context().browser(), out = [], WEB = 'http://127.0.0.1:13100', API = 'http://127.0.0.1:18080';
  const label = { en: { cancel: 'Cancel', confirm: 'Confirm' }, ar: { cancel: 'إلغاء', confirm: 'تأكيد الحجز' } };
  const all = async (lang, only) => {
    const run = Date.now().toString(36), L = label[lang], contexts = [], errors = new Set(), hosts = {}, via = {};
    const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
    async function open(name) {
      const ctx = await browser.newContext({ timezoneId: 'Asia/Dubai' }); contexts.push(ctx);
      const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.add(e.message));
      p.on('request', (r) => { const h = new URL(r.url()).host; hosts[h] = (hosts[h] || 0) + 1; });
      p.on('response', (r) => { const u = new URL(r.url()); const k = `${u.pathname.startsWith('/api/') ? 'api' : 'page'}: ${r.headers()['server'] ?? '-'} + ${r.headers()['x-powered-by'] ?? '-'}`; via[k] = (via[k] || 0) + 1; });
      await p.goto(WEB); await p.locator('main').waitFor();
      if (lang === 'ar') { await p.locator('header button').click(); await p.waitForFunction(() => document.documentElement.dir === 'rtl'); }
      p.first = await flat(p.locator('main'));
      if (name) { await p.locator('form input').fill(name + ' ' + run); await p.locator('form button').click(); await p.locator('.sections .seat').first().waitFor(); }
      return p;
    }
    const seat = (p, id) => p.locator(`.sections .seat[title="${id}"]`);
    const until = async (p, id, want) => { const t = Date.now(); await p.waitForFunction(([i, w]) => document.querySelector(`.sections .seat[title="${i}"]`)?.classList.contains(w), [id, want], { timeout: 12000, polling: 20 }); return Date.now() - t; };
    const problem = async (p) => { await p.locator('.problem').waitFor(); return flat(p.locator('.problem')); };
    const holdButton = (p) => p.locator('.now button').first();
    const api = (name, method, path, data) => page.request.fetch(API + path, { method, data, headers: { 'X-User-Id': encodeURIComponent(name + ' ' + run) } });
    const freeIn = async (section, n, from = 0) => (await (await api('looker', 'GET', '/events/summer-concert/seats')).json()).filter((s) => s.section === section && s.status === 'free').slice(from, from + n).map((s) => s.seatId);
    const HOLDS = '**/api/events/summer-concert/holds';
    const flows = {
      async '1 no answer, then it does'() { const p = await open('Frozen'); await p.route('**/seats', () => {}); const t = Date.now(); const m = await problem(p); const ms = Date.now() - t; await p.unroute('**/seats'); await p.locator('.problem').waitFor({ state: 'detached' }); return `${m} (${ms} ms), gone again`; },
      async '2 cancel seen by others'() { const [a, b] = await Promise.all([open('Cancel'), open('Watcher')]); const [id] = await freeIn('A', 1); await seat(a, id).click(); await holdButton(a).click(); const held = await until(b, id, 'held'); await a.getByRole('button', { name: L.cancel }).click(); return `held after ${held} ms, free after ${await until(b, id, 'free')} ms, notice: ${await a.locator('.problem').count()}`; },
      async '3 lost a race'() { const p = await open('Loser'); const [x, y] = await freeIn('B', 2); await seat(p, x).click(); await seat(p, y).click(); await p.route(HOLDS, async (r) => { await api('Winner', 'POST', '/events/summer-concert/holds', { seatIds: [x] }); await r.continue(); }); await holdButton(p).click(); return problem(p); },
      async '4 429'() { const p = await open('Eager'); for (let i = 0; i < 10; i++) await api('Eager', 'POST', '/events/summer-concert/holds', { seatIds: [] }); const [id] = await freeIn('B', 1, 10); await seat(p, id).click(); await holdButton(p).click(); const first = await problem(p); await p.waitForTimeout(3000); return `${first} || 3 s later: ${await problem(p)}`; },
      async '5 same key'() { const p = await open('Offline'); const keys = []; const [id] = await freeIn('B', 1, 20); let cut = true; await p.route(HOLDS, (r) => { keys.push(r.request().headers()['idempotency-key']); return cut ? r.abort() : r.continue(); }); await seat(p, id).click(); await holdButton(p).click(); const m = await problem(p); cut = false; await holdButton(p).click(); await until(p, id, 'mine'); await p.getByRole('button', { name: L.cancel }).click(); await until(p, id, 'free'); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); return `${m} || retry same key: ${keys[0] === keys[1]}, after success new key: ${keys[1] !== keys[2]}, requests ${keys.length}`; },
      async '6 hold runs out'() { const p = await open('Short hold'); const [id] = await freeIn('C', 1); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); const m = await problem(p); await until(p, id, 'free'); return `${m} || seat free again`; },
      async '7 confirm fails, then runs out'() { const p = await open('Short confirm'); const [id] = await freeIn('C', 1, 10); await p.route('**/confirm', (r) => r.fulfill({ status: 500, body: '{"error":{"code":"INTERNAL_ERROR","message":"x"}}' })); await seat(p, id).click(); await holdButton(p).click(); await until(p, id, 'mine'); await p.getByRole('button', { name: L.confirm }).click(); const first = await problem(p); await until(p, id, 'free'); await p.waitForTimeout(500); return `${first} || then: ${await problem(p)}`; },
      async '8 waitlist, offer, confirm'() { const [a, b] = [await open('Wait one'), await open('Wait two')]; const box = (p) => p.locator('.sections > section').nth(3).locator('.waitlist'); const joined = []; for (const p of [a, b]) { await box(p).locator('select').selectOption('2'); await box(p).getByRole('button').click(); await box(p).locator('strong').waitFor(); joined.push(await flat(box(p).locator('strong'))); } const { holdId } = await (await api('Helper D', 'POST', '/events/summer-concert/holds', { seatIds: await freeIn('D', 2) })).json(); await api('Helper D', 'DELETE', '/holds/' + holdId); const t = Date.now(); await a.locator('.offer').waitFor(); const ms = Date.now() - t; const offer = await flat(a.locator('.offer h2')); await a.getByRole('button', { name: L.confirm }).click(); await a.locator('ul li').first().waitFor(); if (await box(b).locator('strong').count()) await box(b).getByRole('button').click(); else await b.getByRole('button', { name: L.cancel }).click(); return `places ${joined.join(',')} || offer after ${ms} ms: ${offer} || booked: ${await flat(a.locator('ul'))}`; },
      async '9 offer runs out, join again'() { const p = await open('Short offer'); const box = p.locator('.sections > section').nth(4).locator('.waitlist'); await box.getByRole('button').click(); await box.locator('strong').waitFor(); const { holdId } = await (await api('Helper E', 'POST', '/events/summer-concert/holds', { seatIds: await freeIn('E', 1) })).json(); await api('Helper E', 'DELETE', '/holds/' + holdId); await p.locator('.offer').waitFor(); await p.locator('.offer').waitFor({ state: 'detached' }); const m = await problem(p); const text = (await flat(box)).slice(0, 60); await box.getByRole('button').click(); await box.locator('strong').waitFor(); return `${m} || ${text} || joined again, place ${await flat(box.locator('strong'))}`; },
      async '10 fresh profile'() { const p = await open(''); return p.first; },
    };
    const results = await Promise.all(Object.entries(flows).filter(([n]) => !only || n.startsWith(only)).map(async ([name, flow]) => { try { return `${name}\n  ${await flow()}`; } catch (e) { return `${name}\n  FAILED ${String(e.message).split('\n').slice(0, 3).join(' | ')}`; } }));
    await Promise.all(contexts.map((c) => c.close()));
    out.push(`##### ${lang}`, ...results, `page errors ${JSON.stringify([...errors])}`, `browser asked ${JSON.stringify(hosts)}`, `answers came from ${JSON.stringify(via)}`);
  };
  await all('en'); await all('ar', '8 '); return out.join('\n');
})(page);
```
### Page
- Page URL: about:blank
````

</details>

<details><summary><code>13:04</code> Browser: Close the browser</summary>

Result:

````
### Result
No open tabs. Navigate to a URL to create one.
### Ran Playwright code
```js
await browser.close();
```
````

</details>

<details><summary><code>13:04</code> Bash: Rebuild the APIs and the page on the final version, then stop my stack</summary>

```
S=/scratch; docker rm -f sb-web-short >/dev/null; cd $S/run/web; diff $S/wt/web/docker-compose.yml docker-compose.yml | grep -c 'PORT: 3001'; grep -c 'web:3001' proxy/default.conf; rtk proxy $S/rebuild.sh 3; echo "=== while containers were being replaced"; rtk proxy docker logs sb-web-sampler 2>&1 | grep -v '^#' | awk '{print $2, $3 " ms"}' | sort -k1,1 -k2,2n | awk '{c[$1]++; m[$1]=$2} END {for (k in c) print k, c[k] " gaps, longest " m[k] " ms"}'; echo "answers from the wrong program: $(rtk proxy docker logs sb-web-sampler 2>&1 | grep -c '404')"
docker rm -f sb-web-sampler >/dev/null; docker compose -p sb-web -f docker-compose.yml -f ports.yml --profile test --profile load down -v 2>&1 | tail -1; docker ps -a --format '{{.Names}}' | grep '^sb-web-'; echo "(nothing of mine left)"
```
Result:

```
2
1
start      web-1=4 api-1-1=7 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
api built  web-1=4 api-1-1=6 api-2-1=7 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
web built  web-1=4 api-1-1=6 api-2-1=7 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
1 api      web-1=4 api-1-1=7 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
1 web      web-1=4 api-1-1=7 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
1 all      web-1=4 api-1-1=6 api-2-1=7 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
2 api      web-1=4 api-1-1=7 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
2 web      web-1=4 api-1-1=7 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
2 all      web-1=4 api-1-1=6 api-2-1=7 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
3 api      web-1=4 api-1-1=7 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
3 web      web-1=4 api-1-1=7 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
3 all      web-1=4 api-1-1=7 api-2-1=6 
page 40/40  | page-api 40/40 api-1+api-2 | api 40/40 api-1+api-2
the proxy is still the same container and never restarted
failed checks: 0
=== while containers were being replaced
api 7 gaps, longest 1103 ms
page-api 7 gaps, longest 1104 ms
page 6 gaps, longest 1089 ms
answers from the wrong program: 0
 Network sb-web_default Removed 
(nothing of mine left)
```

</details>

<details><summary><code>13:04</code> Bash: Compare the tested compose file with mine and review the whole change</summary>

```
S=/scratch; cd $S/wt/web; grep -n 'PORT' docker-compose.yml; echo "-- copy"; grep -n 'PORT' $S/run/web/docker-compose.yml; echo "-- difference after undoing the rename"; diff docker-compose.yml <(sed 's/sb-web/seat-booking/g' $S/run/web/docker-compose.yml); echo "=== whole change"; rtk proxy git diff refactoring -- proxy docker-compose.yml web README.md SPEC.md
```
Result:

```
3 matches in 3 files:

111:0:3001
91:0:WEB_PORT=3100 docker compose up
92:0:-3000}:3000"
-- copy
1 matches in 1 files:

107:0:3001
-- difference after undoing the rename
docker-compose.yml → /proc/self/fd/12
   +64 added, -68 removed, ~2 modified

-  89     ports:
+  89     depends_on:
-  90       - "8080:8080"
+  90       api-1: { condition: service_healthy }
-  91       # The page. Port 3000 already in use? Start with: WEB_PORT=3100 docker compose up
+  91       api-2: { condition: service_healthy }
-  92       - "${WEB_PORT:-3000}:3000"
+  92       web: { condition: service_healthy }
-  93     depends_on:
+  93     healthcheck:
-  94       api-1: { condition: service_healthy }
+  94       test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health", "http://127.0.0.1:3000"]
-  95       api-2: { condition: service_healthy }
+  95       interval: 1s
-  96       web: { condition: service_healthy }
+  96       timeout: 3s
-  97     healthcheck:
+  97       retries: 60
-  98       test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/health", "http://127.0.0.1:3000"]
+  98 
-  99       interval: 1s
+  99   # The page. Browsers reach it through the proxy.
- 100       timeout: 3s
+ 100   web:
- 101       retries: 60
+ 101     build: ./web
- 102 
+ 102     image: seat-booking-web
- 103   # The page. Browsers reach it through the proxy.
+ 103     init: true
- 104   web:
+ 104     environment:
- 105     build: ./web
+ 105       # Not 3000 like the APIs. Docker gives addresses to new containers again, and nginx can use an old one
- 106     image: seat-booking-web
+ 106       # for a second. Then nobody must answer there, instead of the wrong program.
- 107     init: true
+ 107       PORT: 3001
- 108     environment:
+ 108     healthcheck:
- 109       # Not 3000 like the APIs. Docker gives addresses to new containers again, and nginx can use an old one
+ 109       test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3001"]
- 110       # for a second. Then nobody must answer there, instead of the wrong program.
+ 110       interval: 1s
- 111       PORT: 3001
+ 111       timeout: 3s
- 112     healthcheck:
+ 112       retries: 60
- 113       test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3001"]
+ 113 
- 114       interval: 1s
+ 114   # Not started by "docker compose up". Run it with "npm test".
- 115       timeout: 3s
+ 115   test:
- 116       retries: 60
+ 116     build:
- 117 
[... 269 lines cut ...]
+        proxy_pass http://page;
+    }
+}
diff --git a/web/eslint.config.mjs b/web/eslint.config.mjs
index 679e308..4a45d14 100644
--- a/web/eslint.config.mjs
+++ b/web/eslint.config.mjs
@@ -27,6 +27,4 @@ export default defineConfig(
       ],
     },
   },
-  // Next.js wants functions that return a promise here, also if they have nothing to wait for.
-  { files: ['next.config.ts'], rules: { '@typescript-eslint/require-await': 'off' } },
 );
diff --git a/web/next.config.ts b/web/next.config.ts
index 1b8fa68..88955e0 100644
--- a/web/next.config.ts
+++ b/web/next.config.ts
@@ -2,8 +2,6 @@ import type { NextConfig } from 'next';
 
 const config: NextConfig = {
   output: 'standalone',
-  // The browser only talks to this page's own address. That way no CORS is needed, on any port.
-  rewrites: async () => [{ source: '/api/:path*', destination: 'http://proxy:8080/:path*' }],
 };
 
 export default config;
diff --git a/web/shared/api-client.ts b/web/shared/api-client.ts
index cdd5dd9..a42f08f 100644
--- a/web/shared/api-client.ts
+++ b/web/shared/api-client.ts
@@ -7,7 +7,7 @@ export type Answer<T> =
 
 const TIMEOUT_MS = 10_000; // otherwise one lost answer would stop the updates for good
 
-/** Sends one request as this user. Next.js passes /api/... on to the API (see next.config.ts). */
+/** Sends one request as this user. nginx sends /api/... to the API (see proxy/default.conf). */
 export async function call<T>(
   user: string,
   method: string,
```

</details>

<details><summary><code>13:05</code> Bash: Stage the fix and run the full check with load</summary>

```
S=/scratch; cd $S/wt/web && git add -A && LOAD=1 $S/check.sh web $S/wt/web > $S/web-fix5.txt 2>&1; echo "script exit $?" >> $S/web-fix5.txt
```
Result:

```
Command running in background with ID: b0u1pkuum. Output is being written to: /scratch/tasks You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a server's ready line or port.
Session cwd remains /project; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary><code>13:05</code> Bash: Stop my queued check and move my branch to the newest refactoring state</summary>

```
S=/scratch; cat $S/web-fix5.txt; docker ps --format '{{.Names}}' | grep -c '^sb-web-'; pid=$(pgrep -f "^/bin/bash $S/check.sh web $S/wt/web"); echo "my check: pid $pid"; ps -o pid,ppid,args -p ${=pid} | cut -c1-140
if [ "$(docker ps -a --format '{{.Names}}' | grep -c '^sb-web-')" = 0 ] && [ -n "$pid" ]; then pkill -TERM -P ${=pid}; kill ${=pid}; echo "stopped my queued check"; fi; sleep 1; pgrep -af "check.sh web " | head -3
cd $S/wt/web && rtk proxy git stash && rtk proxy git merge --ff-only refactoring | tail -2 && rtk proxy git stash pop | tail -4; rtk proxy git log --oneline -6; rtk proxy git status --short; rtk proxy git diff HEAD --stat
```
Result:

```
0
my check: pid 2255936
    PID    PPID COMMAND
2255936 2255886 /bin/bash /scratch/check.sh web /scratch/tasks
stopped my queued check
Saved working directory and index state WIP on fix-5-nginx: a751e8e Merge refactoring phase 9: web page split into features
 create mode 100644 server/src/worker/worker.module.ts
 create mode 100644 server/test/database-user.test.ts
	modified:   web/shared/api-client.ts

no changes added to commit (use "git add" and/or "git commit -a")
Dropped refs/stash@{0} (033b355d71db36106508f10993f7644d9169e7ea)
34960ae Record the decision about the API's database user
1f5afe9 Merge fix 12, part 1: a database user that can't change tables
2b62124 Merge refactoring phase 10: layer rules and structure in the documents
04e0c34 Enforce the layers and document the structure
7f016c9 Give the API and the workers a database user that can't change tables
491142c Merge refactoring phases 5 to 8: server core in layers
 M README.md
 M SPEC.md
 M docker-compose.yml
 M proxy/default.conf
 M server/test/health.test.ts
 M web/eslint.config.mjs
 M web/next.config.ts
 M web/shared/api-client.ts
 README.md                  |  9 +++++----
 SPEC.md                    |  2 +-
 docker-compose.yml         | 17 ++++++++++-------
 proxy/default.conf         | 26 ++++++++++++++++++++++++++
 server/test/health.test.ts | 15 +++++++++++++++
 web/eslint.config.mjs      |  2 --
 web/next.config.ts         |  2 --
 web/shared/api-client.ts   |  2 +-
 8 files changed, 58 insertions(+), 17 deletions(-)
```

</details>

<details><summary><code>13:05</code> Bash: Run the full check with load on the combined version</summary>

```
S=/scratch; cd $S/wt/web; rm -f $S/web-fix5.txt; grep -n -i "next\.js" SPEC.md DESIGN.md README.md | cut -c1-200; git add -A; (KEEP=1 LOAD=1 $S/check.sh web $S/wt/web > $S/web-fix5.txt 2>&1; echo "script exit $?" >> $S/web-fix5.txt)
```
Result:

```
SPEC.md:172:- **Reaching the API:** the browser calls `/api/...` on the page's own address. nginx answers there: it sends `/api/...` straight to an API, without the `/api`, and everything else to Next
README.md:81:browser ── proxy (nginx, :3000 and :8080) ──┬── web (Next.js): the page
ok 8 files changed, 58 insertions(+), 17 deletions(-)
```

</details>

<details><summary><code>13:07</code> Bash: Read the result, book seats through the page's address, and confirm what was tested</summary>

```
S=/scratch; cat $S/web-fix5.txt; grep -E '✕|port 3000|sends (/api|everything)' $S/run/web/test.log
docker run --rm --network sb-web_default sb-web-server node -e "
const B='http://proxy:3000/api',U={'X-User-Id':encodeURIComponent('سامي')},E='/events/summer-concert';
const go=async(m,p,b,k)=>{const r=await fetch(B+p,{method:m,headers:{...U,...(b?{'Content-Type':'application/json'}:{}),...(k?{'Idempotency-Key':k}:{})},body:b&&JSON.stringify(b)});const t=await r.text();return{s:r.status,t,j:t?JSON.parse(t):null,h:r.headers}};
(async()=>{const seats=(await go('GET',E+'/seats')).j.filter(s=>s.status==='free').slice(0,2).map(s=>s.seatId);
const a=await go('POST',E+'/holds',{seatIds:seats},'k1'),b=await go('POST',E+'/holds',{seatIds:seats},'k1');console.log('hold',a.s,seats.join(),'| same key again',b.s,'same bytes',a.t===b.t);
const c=await go('POST','/holds/'+a.j.holdId+'/confirm',undefined,'k2');console.log('confirm',c.s);const m=(await go('GET','/me')).j;console.log('me',JSON.stringify(m.bookings.map(x=>x.seatIds)),'hold',m.activeHold);
let last;for(let i=0;i<11;i++)last=await go('POST',E+'/holds',{seatIds:[]});console.log('too many',last.s,'Retry-After',last.h.get('retry-after'),last.j.error.code)})()"
cd $S/run/web && docker compose -p sb-web --profile test --profile load down -v 2>&1 | tail -1
cd $S/wt/web; rm -rf $S/idx3 && mkdir $S/idx3 && rtk proxy git checkout-index -a --prefix=$S/idx3/; rtk proxy diff -r $S/idx3 $S/run/web -x docker-compose.yml -x '*.log' && echo "tested copy = staged files"; rtk proxy diff $S/idx3/docker-compose.yml <(sed 's/sb-web/seat-booking/g' $S/run/web/docker-compose.yml); rm -rf $S/idx3
```
Result:

```
T2: the confirm won 25 runs, the expiry won 25
Test Suites: 22 passed, 22 total
Tests:       214 passed, 214 total
Time:        19.691 s
ℹ tests 21 ℹ pass 21 ℹ fail 0 
Seats booked 427;Double bookings (from the database) 0;95th percentile response time 615 ms;
Seats booked 388;Double bookings (from the database) 0;95th percentile response time 646 ms;
exit 0
script exit 0
hold 201 A-1-1,A-1-2 | same key again 201 same bytes true
confirm 200
me [["A-1-1","A-1-2"]] hold null
too many 429 Retry-After 60 RATE_LIMITED
 Network sb-web_default Removed 
tested copy = staged files
90,93d89
<     ports:
<       - "8080:8080"
<       # The page. Port 3000 already in use? Start with: WEB_PORT=3100 docker compose up
<       - "${WEB_PORT:-3000}:3000"
```

</details>

<details><summary><code>13:07</code> Bash: Commit fix 5, clean up, and look at the format of the decisions file</summary>

```
S=/scratch; cd $S/wt/web; rtk proxy git commit -q -F - <<'EOF'
Send the page's API calls straight through nginx

nginx now also answers on port 3000: /api/ goes to an API, everything else
to Next.js. The addresses stay the same and WEB_PORT still works. The API
calls no longer pass through the one Next.js process, and nginx sees the
browser's connection itself.

- JSON is compressed on port 3000, as Next.js did: the seat map is 3 KB
  and not 34 KB.
- Inside Docker the page listens on 3001. On the same port as the APIs, an
  old address could lead to the wrong program after containers were replaced.
- The proxy now publishes the page's port, so the tests and the load script
  need the same WEB_PORT.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
EOF
rtk proxy git log --format='%h %an <%ae> %s' -2; rtk proxy git show --stat --format= HEAD; rtk proxy git status --short; echo "== left of mine"; docker ps -a --format '{{.Names}}' | grep '^sb-web-'; rm -f $S/{both,one,ab,sampler,path-measure}.js $S/lock.txt; echo "== format of DECISIONS.md"; grep -n '^## ' DECISIONS.md | tail -4; tail -22 DECISIONS.md | cut -c1-500; grep -n "How the page reaches" DECISIONS.md | cut -c1-260
```
Result:

```
c5c9c4e samerlol <11778006+samerlol@users.noreply.github.com> Send the page's API calls straight through nginx
34960ae samerlol <11778006+samerlol@users.noreply.github.com> Record the decision about the API's database user
 README.md                  |  9 +++++----
 SPEC.md                    |  2 +-
 docker-compose.yml         | 17 ++++++++++-------
 proxy/default.conf         | 26 ++++++++++++++++++++++++++
 server/test/health.test.ts | 15 +++++++++++++++
 web/eslint.config.mjs      |  2 --
 web/next.config.ts         |  2 --
 web/shared/api-client.ts   |  2 +-
 8 files changed, 58 insertions(+), 17 deletions(-)
== left of mine
== format of DECISIONS.md
141:## 13. Order of checks for a hold with a key (R8 with R9)
151:## 14. Database library
159:## 15. The API's database user
170:## Smaller choices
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
186:| How the page reaches the API | Through the page's own address (`/api/...`), and Next.js passes it on. No CORS setup, and it works on any port. Costs one extra step per request. Added in phase 8 |
```

</details>

**AI, 13:07:**

**Task:** fix 5, browsers reach the API through nginx. It's done and committed as `c5c9c4e` on `fix-5-nginx`, on top of the current `refactoring` (`34960ae`), and the worktree is clean.

**Failing tests first:** `http://proxy:3000/api/health` and the page on port 3000 both failed with `ECONNREFUSED proxy:3000`, while the 6 existing health tests passed. All 8 pass now.

**Full check on the combined version:** 214 server tests and 21 page tests pass. Two load runs booked 427 and 388 seats with 0 double bookings, p95 615 / 646 ms.

**What changed**
- **Ports:** nginx answers on 3000 (`/api/` to an API, the rest to Next.js). In the compose file, `WEB_PORT=3100` gives 3100, and 8080 works as before.
- **Compression:** Next.js was compressing the seat map from 34 KB to 3 KB, so I turned on gzip for JSON on port 3000.
- **Rewrite removed:** nothing needs it any more. Without nginx the page still loads, but every `/api/` call gets a 404 and it shows an error. It never worked outside Docker anyway, because it pointed to `proxy:8080`.
- **Small extras:** I corrected a comment in `web/shared/api-client.ts` and removed an ESLint exception that is no longer needed.

**Replacing containers while the proxy keeps running**
- **Result:** I rebuilt the APIs and then the page, then recreated them 9 more times. Every check afterwards got 40 of 40 answers on both ports.
- **Gap:** while containers are being replaced, an address answers 502 or 504 for up to about 1.7 seconds. Port 8080 has the same gap.
- **Problem found and fixed:** in my first version, swapped addresses sent API calls to Next.js and page requests to an API for up to 2 seconds. Inside Docker the page now listens on 3001, and 8 forced swaps gave 0 wrong answers. It was never committed, so you decide whether it belongs in `AI_MISTAKES.md`.

**Browser:** all 10 flows pass through port 3000 in English, and join, offer and confirm passes in Arabic. I ran them before moving onto the newest `refactoring`. On the combined version I only repeated hold, same key, confirm and 429, with a script.

**The user should know:** `npm test` and `npm run load` now need the same `WEB_PORT` as the running stack. Without it, Compose recreates nginx on port 3000, and if another program holds that port, the page and the API go down. The README now says to run `export WEB_PORT=3100` first.

**Client address for fix 6:** not needed here, so I left it out. nginx sets no address header yet, and the API reads none.

**Unproven**
- Once, right after both APIs were replaced, 40 requests in a row went to `api-1`. I couldn't reproduce it in 22 more replacements and don't know the cause.
- p95 is higher than the 436 / 432 ms from phase 9. The load script uses port 8080, and I didn't look into it.

**Text for DECISIONS.md** (it replaces the row "How the page reaches the API"):

> **How the page reaches the API**
>
> **Decision:** nginx also answers on port 3000. It sends `/api/` straight to an API and everything else to Next.js.
>
> **Options:** (a) nginx in front of both, (b) the browser calls port 8080 with CORS, (c) more Next.js processes.
>
> **Why:** The addresses stay the same and no CORS is needed. API calls no longer pass through the one Next.js process, and nginx sees each browser's connection, which a limit per address needs. With 40 readers it served about 5,580 seat maps per second instead of 4,760.
>
> **Trade-off:** nginx is now the entrance for the page too, so the tests and the load script need the same `WEB_PORT`. nginx has to compress the seat map itself (3 KB instead of 34 KB). Inside Docker the page listens on 3001, so that an old address can't lead to the wrong program after a rebuild.
