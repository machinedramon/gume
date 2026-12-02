# Gume · renewal workbench

A prototype for a customer-success manager who looks after 40 accounts and can personally intervene with only a few of them each week: two, this week. It keeps three questions apart that a single health score would blur: what an account is worth, what evidence of risk exists, and what work can actually be done.

- **Prototype:** https://renewal.206-183-130-64.sslip.io
- **Repository:** https://github.com/machinedramon/gume
- **Thirty-second film:** https://renewal.206-183-130-64.sslip.io/media/gume-film.mp4
- **Recorded walkthrough (1 min 43 s):** https://renewal.206-183-130-64.sslip.io/media/gume-walkthrough.mp4

No login and no setup. Data is synthetic. Everything you change is stored in your own browser, so you cannot break the demo for anyone else; **Reset sample data** (in the header, or in the **Guide** on a phone) restores the six starting accounts.

Three companion pages:

- **[docs/BRIEF.md](docs/BRIEF.md)** takes the challenge line by line and says where each requirement is and how it was checked. It also says plainly where the prototype goes beyond the brief.
- **[docs/TESTS.md](docs/TESTS.md)** lists every one of the 139 automated tests, what each proves and why it was written.
- **[docs/PRODUCT.md](docs/PRODUCT.md)** explains what the product is for, how it is used, and why it looks and moves the way it does.

## The problem

| | |
|---|---|
| **Buyer** | Head of customer success at a B2B subscription software company. |
| **Primary user** | A customer-success manager with 40 accounts and time for two personal interventions this week. |
| **Second actor** | The account owner, who follows through on a plan. Simulated on the **Account owner** page; there is no login. |
| **Workflow replaced** | Renewal dates, usage and support notes kept in three separate spreadsheets, compared by hand. |
| **Business outcome** | The week's interventions go to accounts where there is evidence of a problem, time to act and an action that fits, and the reason is written down. |

## Reviewer walkthrough (about five minutes)

The same steps are [recorded on the deployed app](https://renewal.206-183-130-64.sslip.io/media/gume-walkthrough.mp4) by `apps/web/scripts/make-walkthrough.mjs`. Each step in that script is also an assertion, so the recording only exists because every step passed.

A two-second intro plays on the first visit; any key or tap skips it.

1. Open the prototype. The whole app fits one screen: the queue on the left, one account on stage on the right. The queue groups accounts by attention status. **Atlas**, the largest contract, is in *On track*: value alone does not put an account in front of the manager.
2. Open **Cove**. Adoption is 80% and the sponsor is positive, but a critical issue is open. The signals conflict and all of them stay on screen; the status follows the observed risk.
3. Open **Drift**. Adoption and sponsor sentiment are unknown. Drift is in *Needs information*: it is not called at risk, and it is not called healthy. The adoption reading says "This is not the same as 0% usage".
4. On **Cove**, press **Plan this account**. A sheet opens. Press **Save plan** with nothing filled in: each missing field is named. Choose *Run an adoption recovery session*: a warning says it does not fit the evidence, without blocking. Choose *Escalate the support issue*, set a follow-up date and save. The plan appears with the evidence it was based on, and its token leaves the tray in the header and lands on the Cove row.
5. On **Drift**, press **Plan this account**: the form opens on *More information needed*. Say what must be found out, set a date and save. It does not use an intervention.
6. **Reload the page.** Both plans are still there.
7. On **Cove**, press **Mark resolved** on the support signal. The account moves from *Act now* to *On track*, the queue row moves with it, **History** records both ends of the change, and the saved plan is flagged "may no longer be needed".
8. Optional: save an intervention on **Ember**, then try a third on **Beacon**. It is refused, naming the two accounts that hold the interventions. Search for `zzz` to see the empty state. Open **Account owner** to record follow-through. Press **Draft with AI** on Beacon.

## Product decisions

### Three separate things, never one score

| | Question | How the app shows it |
|---|---|---|
| **Commercial value** | What is the contract worth? | A dollar figure. It plays no part in the status. |
| **Evidence of risk** | What was observed, and what is missing? | Signals, each either a reading or explicitly *Unknown*. |
| **Actionable work** | Is there an intervention that fits, with an owner and a date before renewal? | The plan. |

### Risk signal, hypothesis and agreed plan

They are different types in the code and different panels on the account.

- **Signal** (1 · Observed): a reading that exists, or a reading marked unknown with the reason. A named rule turns a reading into a *risk signal*.
- **Hypothesis** (2 · Interpreted): a possible explanation written by the manager or drafted by AI. Always labelled *Unverified*. It never changes the status.
- **Plan** (3 · Agreed): an intervention or an information request, with an owner and a follow-up date. It stores which evidence it was based on.

### How an account gets its status

The status is a label produced by fixed rules. It is not a score and not a prediction of churn.

| Status | Rule |
|---|---|
| **Act now** | At least one risk signal is observed and the renewal is 30 days away or fewer. |
| **Watch** | At least one risk signal is observed, but the renewal is more than 30 days away. |
| **Needs information** | No risk signal is observed, but at least one reading is missing. |
| **On track** | Every reading is available and none matches a risk rule. |

A reading becomes a risk signal when:

- a support issue is open (critical or not);
- adoption fell by 20 percentage points or more since the previous reading;
- adoption is below 40%;
- the sponsor is unreachable, or negative;
- budget approval is pending.

**Assumptions.** The 30-day window, the 40% line and the 20-point drop are choices made for this prototype, not findings. They live in one object (`THRESHOLDS` in `packages/domain/src/rules.ts`), and the in-app **Guide** is rendered from the same rule objects the code evaluates, so the explanation cannot drift from the behaviour. All risk signals weigh the same: there is no severity ranking between, say, low adoption and a critical issue.

**Missing information.** A reading is a tagged type, `known` or `unknown`. There is no numeric default, so the compiler does not allow unknown adoption to be read as 0%. A missing reading never creates a risk signal and never hides one: an account with unknown adoption and an unreachable sponsor is still *Act now*, and the gap is still listed.

### How this week's interventions are allocated

The brief says the manager can intervene with two accounts *this week*. That is a fact about one week, not a rule, so it is data: the app starts at two and the manager can set it from 0 to 4 in the **This week** sheet (press the tray in the header). It cannot be lowered below what is already committed.

1. **Evidence and timing decide who is a candidate.** Only *Act now* accounts qualify. Atlas ($100,000) is never suggested because nothing is observed to be wrong. Drift gets an information request instead of an intervention.
2. **Contract value only orders the candidates**, with the sooner renewal first when values are equal. As many as there are free interventions are marked *Suggested*.
3. **The manager decides.** The suggestion is a sort order with its reasoning shown, and any candidate can be given an intervention.

With the seeded data and the default of two, three accounts compete for two interventions: Cove and Ember are suggested, and Beacon is not. The two largest contracts are Atlas and Cove, so this is not "pick the two biggest".

**Known weakness.** Beacon has the strongest evidence (adoption fell from 70% to 20%, sponsor unreachable) and the smallest contract, so it ranks last. The app says so on Beacon itself and invites the manager to overrule. A product with real data would need to learn whether value is the right tie-breaker.

An intervention beyond the week's limit is refused, not just warned about: that limit is the constraint the whole tool exists for. The refusal names the accounts holding the interventions and offers the three ways out: release one, raise the week's limit, or record an information request. An intervention that does not fit the evidence is only warned about, because the manager may know something the signals do not.

### The six seeded cases

| Account | Value | Renewal | Status | Why |
|---|---|---|---|---|
| Cove | $80,000 | 21 days | Act now · suggested | Critical issue open, despite 80% adoption and a positive sponsor. |
| Ember | $55,000 | 7 days | Act now · suggested | Adoption 35% and budget approval pending. |
| Beacon | $18,000 | 14 days | Act now · not suggested | Adoption fell 70% → 20%, sponsor unreachable. Smallest contract of the three. |
| Drift | $40,000 | 30 days | Needs information | Adoption and sentiment unknown. Nothing observed to act on. |
| Atlas | $100,000 | 45 days | On track | No risk signal. Largest contract. |
| Field | $25,000 | 60 days | On track | The only issue is resolved. |

### The sample day is fixed

The brief gives renewal distances relative to a sample day. The app pins that day (2 December 2026) and shows it in the header instead of reading the clock, so a reviewer who opens it next week still sees Ember seven days from renewal.

### Important trade-off

**Explainable rules over a ranked score.** Every status can be traced to a sentence a manager can argue with. The cost is bluntness: all risk signals weigh the same, thresholds are hard edges (39% is low, 40% is not), and the tool cannot say that one account is more at risk than another. I chose that because a score would look like a prediction the data cannot support.

## Proposed success metric

**Share of accounts that need attention before a renewal in the next 30 days and have a timely, evidence-backed plan.**

- *Needs attention*: at least one risk signal or one missing reading.
- *Evidence-backed*: the intervention matches a risk signal currently observed, or it is an information request on an account with a missing reading.
- *Timely*: the follow-up date is on or before the renewal date.

It is shown in the tray in the header and explained in the **This week** sheet (0 of 4 with the seeded data). In a real deployment I would measure it weekly from stored plans and signals, per manager, and compare it with the same measure from the spreadsheet process before rollout.

**Limitations.** It measures whether a plan exists, not whether the account renews. It can be inflated by saving weak plans. Because the manager has a few interventions for possibly more accounts, 100% is only reachable through information requests, so a rising number may mean more questions asked, not more problems solved. It should be read next to renewal outcomes, never in place of them. This prototype has not demonstrated any effect on churn, revenue or time saved, and no customer research was done.

## Deliberately left out

- Live analytics, support-desk integration, CRM sync, real outreach and any churn model (out of scope in the brief).
- Authentication and per-user permissions. The account owner is one simulated page.
- More than six accounts. The queue has search, filters and sorting for 40, but I kept the data to the cases in the brief so every row can be checked by hand.
- Severity or weighting between risk signals.
- Plans over time: one plan per account, one week, no history of past weeks.
- Translations.

## Scope

The brief asks for one small workflow in three to five focused hours, and to put a usable core ahead of extra screens and branding. The core described above, with its tests, the deployment and this README, was built and deployed first. A visual identity, two themes, an installable offline app, an intro and motion were added afterwards, and the total time went well past five hours. They change no rule and no step of the workflow. They are described in [docs/PRODUCT.md](docs/PRODUCT.md) so they can be set aside when judging the core.

## Architecture

```
packages/domain   Pure TypeScript. Rules, validation, commands, seed. No dependencies.
apps/web          Rsbuild + React. The workbench.
apps/api          Node + Hono. One stateless endpoint for AI hypothesis drafts.
```

| Choice | Why |
|---|---|
| **Functional core in `packages/domain`** | Every rule the brief asks to check is a pure function with no framework around it, so it is tested directly and reused by the API. Nothing in it reads the clock or generates ids; the caller passes those in. |
| **State changes through one `apply(state, command)` function** | Every change is validated in one place and appends an activity event. A change of status is recorded on the event with both ends, which is what makes "why did this move?" answerable. |
| **Ports and adapters at the edges** | The app talks to a `WorkbenchRepository` and a `HypothesisAssistant` interface. The adapters (browser storage, HTTP) are chosen in one composition root, `apps/web/src/app/App.tsx`. |
| **Browser storage for persistence** | Each reviewer gets a private sandbox with nothing to configure, and the core workflow keeps working if the server is down. The cost: data lives in one browser and is not shared between manager and owner on different machines. A server adapter would implement the same three methods. Stored data carries a schema version; unreadable data is replaced by the seed and the app says so. |
| **Stateless API, only for AI** | The model key must stay on a server. Keeping account data out of it means there is no database to run, migrate or leak. |
| **Atomic design in `apps/web/src/ui`** | `atoms` (Button, Badge, Field, Token, Burst, Skeleton), `molecules` (StatusBadge, EvidenceStrip, Runway, Sheet, Callout, Section…), and feature folders that compose them into screens. All colours, spacing and motion come from `styles/tokens.css`. |
| **No micro-frontends** | They solve independent teams shipping parts of a large product. This is one workflow built by one person; they would add build and runtime complexity with nothing to show for it. |
| **Rsbuild** | Fast builds and almost no configuration for React + TypeScript + CSS Modules. |
| **View Transitions API for motion** | Rows, the stage and the intervention tokens move between states with no animation library. A view transition paints its moving parts above everything else, so changes made under an open sheet skip it, and the header, tab bar and queue toolbar are layers of their own that stay on top. Switched off under `prefers-reduced-motion`. |
| **Skeletons only where something is fetched** | Local data renders immediately, so a skeleton there would be fake loading. The AI drafts wait on the network and are the only place with one. |
| **Filters in the URL** | Search, status filter and sort survive a reload and can be shared as a link. |
| **A hand-written service worker** | It precaches the built files, listed at build time by `apps/web/scripts/build-sw.mjs`, so the app opens offline. It never intercepts `/api`. |

### The AI feature

Optional by the brief, and kept outside the core workflow: nothing depends on it, and if it fails the page says so and manual hypotheses still work.

**Draft with AI** sends one account's readings to the API, which asks a Gemini model for up to three hypotheses in a fixed JSON shape. Before anything is returned, the API checks each draft in code against the same readings and drops it when:

- it names no reading it rests on;
- every reading it names is unknown (nothing observed supports it);
- it contains a number that is not in the account's facts;
- it is longer than one sentence should be, or repeats another draft.

Drafts are shown as unverified and nothing is saved unless the manager keeps one; a kept draft stays labelled as AI-written. A hypothesis cannot change a status, so the model has no path to the queue order.

Run against the six seeded accounts (`npm run check:seeds -w @rw/api`), the model returned no hypothesis for Atlas and none for Drift, and kept Cove's conflict in its one hypothesis. That is one run, not an evaluation.

Limits of the check: it is mechanical. It can tell that a draft does not cite what is not there; it cannot tell whether the draft is plausible or useful. Free-text notes on a signal reach the prompt, so they are length-capped and the model is told to treat them as data, but that instruction is not a guarantee.

Cost control on a public URL: eight uncached drafts per visitor every ten minutes, 200 a day in total, and a cache keyed on the readings, so repeat views of the same account are free. If the first model answers with a server error, a second model is tried.

## Local setup

Requires Node 20 or later.

```bash
npm install
npm run dev          # the workbench, http://localhost:5173
```

The AI drafts are optional. To enable them locally:

```bash
cp apps/api/.env.example apps/api/.env    # then set GEMINI_API_KEY
npm run dev:api                            # http://127.0.0.1:8787, proxied by the dev server
```

Other commands:

```bash
npm test             # domain and API unit tests
npm run typecheck
npm run e2e          # Playwright, builds and serves the app first
npm run build        # apps/web/dist and apps/api/dist/server.cjs
```

To run the end-to-end tests against a deployed copy: `E2E_BASE_URL=https://… npm run e2e`.

## What was tested

**Automated**

- **Domain, 44 unit tests** (`packages/domain/test`): the status of each seeded account; unknown adoption is a gap and differs from a real 0%; a missing reading does not hide an observed risk; Cove's conflicting signals; boundaries (39% / 40% adoption, a 19- / 20-point drop, 30 / 31 days, follow-up on the renewal day and the day after, on the sample day and the day before); incomplete plans; the intervention beyond the limit; editing a plan without double-counting it; status changes recorded on the event; a plan going stale; hypotheses not affecting status; the metric; the week's limit.
- **API, 16 unit tests** (`apps/api/test`): each grounding rule, cache, rate limit, malformed input, missing key, model down, fallback to the second model, malformed and blocked model replies. The model is faked in these tests.
- **End to end, 79 Playwright tests** (`apps/web/e2e`), run on a local build and against the deployed URL:
  - *The workflow:* the walkthrough above including the reload; validation messages; the fit warning; the refused intervention; a recovered reading moving Drift to *Act now*; the account owner page; the empty state; saving a plan with the keyboard alone; recovery from unreadable stored data.
  - *Every size:* a sweep of 23 widths from 320 to 1920 px at two heights audits each screen for the page scrolling, parts overlapping, text cut off inside a control and content sticking out of its card (`layout.spec.ts`, 46 tests).
  - *The frame:* the page itself never scrolls; on a phone the queue and the account are separate screens, the panels are tabs and forms are a bottom drawer; an iPhone 15 at both of its heights has no overflow in either direction; the header tray is never cut at 393 or 360 px; on a tablet the account header is compact and none of its parts overlap.
  - *The app:* switching theme and keeping it; following the system theme; changing the week's limit; closing a sheet with Escape, the X, a click outside and by pulling it down; sheets never stacking; status filters; the manifest, its icons and its ten presentation images; the install card; opening with the network off; the intro, in a browser and as an installed app; the moments.

[docs/TESTS.md](docs/TESTS.md) gives the reason for each test. [docs/BRIEF.md](docs/BRIEF.md) maps each requirement of the brief to the tests that cover it.

**Manual checklist** (run it on the deployed URL)

- [ ] Steps 1 to 7 of the walkthrough.
- [ ] Tab through the queue and one account: every control is reachable and shows a focus ring.
- [ ] Narrow the window below 960px: the queue and the account become separate screens, and a tab bar appears at the bottom.
- [ ] Open the app in two tabs, save a plan in one, and see it appear in the other.
- [ ] Press **Draft with AI** on Beacon, then on Drift.

**Not tested**

- Screen readers. Roles, labels and live regions are in place and the tests select by them, but no screen reader was run.
- Browsers other than Chromium. View transitions fall back to an instant update where unsupported.
- Installing on real devices. The manifest, icons and offline start are tested in Chromium; iOS installs from Safari's share menu and was not tried.
- How motion looks and feels, and the intro's sound. Tests check structure (what appears, what stays, what closes); the test browser does not allow sound.
- The quality of AI drafts beyond one run on six accounts.
- Behaviour with 40 real accounts, or with long account names and notes.
- Load on the API beyond the unit-tested limits.

## Known limitations

- Data lives in one browser. Clearing site data loses it.
- Updating adoption always treats the previous value as the comparison point, so correcting a typo can create or remove a "drop".
- One plan per account, and every saved intervention counts against "this week", because the sample day never advances.
- Marking a plan as followed through does not change any signal. That is deliberate (only a new reading is evidence), but it means the owner cannot close the loop alone.
- The API's limits and cache are in memory and reset when it restarts.
- After a new deploy, a copy that is already open or installed picks up the new version on its next start, not immediately.
- The intro often plays without sound on a first visit, because browsers block sound until the person has interacted with the page.

## Next steps

1. Validate the thresholds and the value tie-breaker with real renewal outcomes before trusting the order.
2. A server-backed repository and real identities, so manager and owner see the same data.
3. Time: advance the week, carry plans forward, flag overdue follow-ups.
4. Import from the three spreadsheets, with every unparseable cell landing as *Unknown* and its reason.
5. A proper evaluation set for the AI drafts, graded by customer-success managers.

## How AI tools were used

I built this with Claude Code as a coding agent, and I am not hiding it: directing an agent well is part of the job this role asks for. The agent wrote fast. What to build, what to refuse and when it was good enough were mine.

### What I brought

- **Engineering direction.** I set the constraints before any code existed: Rsbuild, atomic design for components, no micro-frontends, clear patterns on both sides, hosting on my own server beside other live services, Gemini as the model provider. I asked for an architecture proposal first and approved the product model, the architecture and the deployment plan before each was carried out.
- **Product judgement.** I questioned whether "two interventions" was a permanent rule, which is why the week's limit is editable. I said plainly when I could not tell what the software was for, and that led to the guide and to the separate documents for the evaluator. I asked for an audit of the result against the brief instead of assuming it matched.
- **Creative and art direction.** I rejected the first design as generic and the second as too stiff, and set the direction of the third: one full-height screen like a cockpit, secondary content in modals on desktop and drawers on a phone, softer shapes. I rejected the dark theme until it was right, set how far the two halves of the mark overlap, asked for motion that means something for each kind of action, for an intro that simply plays, and for store-quality install images with a proper device frame. I chose the name: a short Portuguese word with no existing app behind it.
- **Prompting as a discipline.** I gave the standard up front, worked in stages with an approval between them, and rejected work with a specific reason each time, so every round got narrower. I stopped the agent when it ran ahead (it began the video before the product had a name) and I required that every test be explained, not only passing.
- **Testing on real devices.** I used the app on my own phone, installed, and reported what no automated check had seen: a cut header on an iPhone 15, a drawer that showed the list beneath it, rows painted over the toolbar, an intro that played only once after installing, a tablet layout that broke. Each was reproduced, fixed and turned into a test.

### What the agent did

It proposed the product model (three axes, the four statuses, the allocation order, the separation of signal, hypothesis and plan), and wrote the code, the tests, the film script and the first draft of these documents.

### How the result was verified

The unit and end-to-end tests above were run and pass, locally and against the deployed URL; [docs/TESTS.md](docs/TESTS.md) gives the reason for each one. The agent captured screenshots at desktop and phone sizes, including frame-by-frame captures of transitions, to reproduce each defect I reported before fixing it. The six seeded accounts were run through the real model. Defects found by the tests rather than by eye include: a model that was returning 503 for minutes at a time (hence the fallback), a page wider and taller than a phone screen, and a broken manifest link after one deploy.

### Where the agent was wrong

Three designs were needed before one was acceptable. Its checks passed while the app was still broken on my phone, more than once. It widened the scope well beyond a small workflow because I kept raising the bar; that trade-off is mine and is stated under [Scope](#scope).
