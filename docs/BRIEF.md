# Brief, checked line by line

This page takes each thing the challenge asks for and says where it is in the prototype and how it was checked. It is written for the reviewer, so that an intentional product decision can be told from an implementation error.

Tests are named by file:

- `domain` is `packages/domain/test/domain.test.ts` (44 unit tests)
- `api` is `apps/api/test/api.test.ts` (16 unit tests)
- `walkthrough`, `app` and `intro` are the Playwright files in `apps/web/e2e` (79 end-to-end tests, 46 of them a sweep of screen sizes; run locally and against the deployed URL)

## Core workflow

| The brief asks for | Where it is | How it was checked |
|---|---|---|
| Open an account queue | The left side of the screen; on a phone, the first screen. | `walkthrough`: "the queue separates value, evidence and missing information" |
| Inspect renewal, value and risk evidence | Each row shows the contract value, the days to renewal drawn to scale, and the four readings (adoption, support, sponsor, budget). | Same test |
| Understand why particular accounts may deserve attention now | Rows are grouped by status. Each account lists the reasons for its status in words ("Why this account is in Act now"), and says whether it is suggested for an intervention and why. | Same test; `domain`: "seeded cases" |
| Inspect an account | Selecting a row puts the account on stage: header, signals, hypotheses, plan. | `walkthrough`: "compare Cove and Drift…" |
| Choose an intervention appropriate to its problem | **Plan this account** lists four interventions, each for one kind of problem. Those that match an observed risk signal are marked "Fits a signal on this account". Choosing one that does not fit shows a warning and still allows saving. | `domain`: "warns, without blocking, when the intervention does not fit the problem"; `walkthrough`, same test |
| Save an intervention, owner and next follow-up date | The plan form. All three are required; the date must fall between the sample day and the renewal. | `domain`: "incomplete and invalid plans" (7 tests) |
| Or record that more information is needed | The second option in the same form. It asks what must be found out, and does not use an intervention. | `domain`: "still allows an information request, which does not use a slot" |
| Show the saved plan alongside the supporting evidence | The plan panel lists "Evidence this plan was based on", each item marked as still observed or no longer observed. On a wide screen the signals panel is beside it. | `walkthrough`: expects "A critical support issue is open · still observed" in the plan |
| Update a signal or resolve a concern | The pencil on each signal opens an editor; an open issue has **Mark resolved**. | `walkthrough`: "resolving the issue…", "a recovered reading…" |
| Make the resulting state understandable | A message names the old and new status; the row moves to its new group; **History** records both ends; a plan whose evidence is gone is flagged "may no longer be needed". | Same tests; `domain`: "an update that changes the attention status" (6 tests) |
| Retain changes and plans after reload | Browser storage. | `walkthrough`: reload step in "compare Cove and Drift…" |
| Handle no matching accounts | Search or filter with no result shows "No accounts match" and a button to clear. | `walkthrough`: "a search with no match…" |

## Decisions and checks the brief names

| The brief asks for | Answer | Where |
|---|---|---|
| How two interventions are allocated without simply taking the two largest contracts | Evidence and timing decide who is a candidate; contract value only orders the candidates. With the seeded data the two largest contracts are Atlas and Cove; the suggestion is Cove and Ember. | README, "How this week's interventions are allocated"; `domain`: "suggests two accounts from those with evidence, not the two largest contracts" |
| Distinguish a risk signal, a hypothesis and an agreed plan | Three types in the code, three panels on screen, three visual treatments (solid, dashed, filled). A hypothesis cannot change a status. | README, "Risk signal, hypothesis and agreed plan"; `domain`: "hypotheses never change the attention status" |
| Check missing usage | Unknown adoption is a separate type from a number, never read as 0%. | `domain`: "missing usage" (3 tests) |
| Check conflicting signals | Cove keeps its healthy adoption and positive sponsor on screen next to the open critical issue. | `domain`: "conflicting signals" |
| Check an incomplete plan | Refused, naming each missing field. | `domain`: "incomplete and invalid plans" |
| Check an update that changes the attention status | Cove from *Act now* to *On track*; Drift from *Needs information* to *Act now*. | `domain` and `walkthrough`, as above |
| A reviewer walkthrough comparing Cove and Drift, recording a plan and reloading | README, "Reviewer walkthrough". The same path is automated. | `walkthrough`: "compare Cove and Drift, record both plans, and find them after a reload" |
| A metric, with its limitations, not a claim of prevented churn | Share of accounts needing attention before a near renewal that have a timely, evidence-backed plan. The README says what it does not measure. | README, "Proposed success metric" |

## Things the brief says not to do

| Rule | How the prototype keeps it |
|---|---|
| Missing adoption is not zero usage | The reading says "Unknown" and "This is not the same as 0% usage". The type system has no numeric fallback. |
| Conflicting or unavailable signals must remain visible | Nothing is collapsed into a score; every reading is on the row and on the account. |
| Do not turn missing information into a fabricated fact | A missing reading creates no risk signal. The AI check drops any draft that rests only on unknown readings or contains a number that is not in the account's facts. |
| Do not present a rule-based score as a prediction | There is no score. The status is a label, and the account says "Fixed rules, not a prediction". |
| These examples do not establish causality | Rules only state what was observed. Hypotheses are worded as possibilities and labelled unverified. |
| No ordering is prescribed | The order is the app's suggestion, shown with its reasoning; the manager can sort differently and commit any candidate. |
| No live analytics, support integration, outreach, churn model or CRM sync | None of them exists. |
| Synthetic data; no real records, passwords or secrets | Six invented accounts. The model key is on the server only and is not in the repository. |

## Delivery

| The brief asks for | Status |
|---|---|
| A public, deployed prototype | https://renewal.206-183-130-64.sslip.io |
| A public repository | https://github.com/machinedramon/gume |
| Usable without importing data or configuring services | Yes. No login. |
| Context, an understandable action, visible confirmation | Reasons on each account; a named button per action; a confirmation message and a "Plan saved" notice. |
| A meaningful exception | An intervention beyond the week's limit is refused, naming who holds the interventions and the ways out. |
| An empty or no-matching-results state | Yes, in the queue and in the account owner view. |
| Readable hierarchy, labelled controls, keyboard-accessible actions, clear validation | Form fields have visible labels and error text tied to them. Icon-only buttons have an accessible name and show it on hover. The core flow is tested with the keyboard alone. |
| Changes survive a reload; browser storage explained | Yes; explained in the README. |
| A simulated second actor, clearly labelled | The Account owner view says "This view is a simulation". |
| README: buyer, user, outcome, workflow replaced, trade-off, metric, what was left out | Yes. |
| README: setup, engineering choices, what was tested, limitations, next steps, what remains untested | Yes. |
| Explain the AI's contribution, your changes and your checks | README, "How AI tools were used". |
| What was tested, and why | [TESTS.md](TESTS.md) gives the reason for each of the 139 tests. |
| An optional recording | [The walkthrough, recorded on the deployed app](https://renewal.206-183-130-64.sslip.io/media/gume-walkthrough.mp4), every step checked by the script that recorded it (`apps/web/scripts/make-walkthrough.mjs`). Also [a thirty-second film](https://renewal.206-183-130-64.sslip.io/media/gume-film.mp4), made by `apps/web/scripts/make-film.mjs`. |

## Where this goes beyond the brief

The brief asks for one small, finished workflow in three to five focused hours, and to "prioritize a usable core experience over extra screens or elaborate branding". It is fair to say plainly that this prototype goes past that.

- **Built first, within that scope:** the domain rules and their tests, the queue, the account page, plans, persistence, the simulated owner, the deployment and the README. That version was deployed and submitted-ready before anything below was started.
- **Added afterwards, by choice:** a visual identity, light and dark themes, a one-screen layout with sheets, an installable app that works offline, an intro, small animations that answer actions, and an editable weekly limit. They are described in [PRODUCT.md](PRODUCT.md).

None of the additions changes a rule, a status or the workflow, and the total time spent was well over five hours. If you are judging the core, the tables above are the whole of it; the rest can be ignored.

Two of the additions touch things the brief does say:

- **The week's limit is editable** (0 to 4, starting at 2). The brief says the manager can intervene with two accounts "this week", which reads as a fact about one week, so it is data. With the default nothing differs from the brief.
- **An intro plays for about two seconds on the first visit.** It delays a first-time reviewer by that long, once. Any key or tap skips it.

## Known gaps

- Six accounts, not forty. Search, filters and sorting are there for forty, but nothing was tried at that size.
- No screen reader was run. Roles and names are in place and the tests select by them.
- Only Chromium was tested. Animations fall back to an instant change elsewhere.
- On a phone the signals and the plan are on separate tabs. The plan still lists its evidence, but the two panels are not side by side as on a wide screen.
- The AI drafts were run once against the six seeded accounts. That is a smoke test, not an evaluation.
