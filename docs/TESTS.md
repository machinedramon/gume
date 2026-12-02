# Every test, and why it exists

There are 139 automated tests. This page lists each one, says what it proves, and gives the reason it was written. A test with no reason is noise, so each one here is tied to a line of the brief, a rule of the product, or a defect that was actually found.

## How the tests are arranged

| Layer | Where | Tests | What it is for |
|---|---|---|---|
| **Rules** | `packages/domain/test/domain.test.ts` | 44 | The product's decisions: statuses, plans, the week's limit, the metric. Pure functions, so each rule is checked directly, with no browser in the way. |
| **AI guard** | `apps/api/test/api.test.ts` | 16 | The code that stands between the model and the screen. The model itself is replaced by a fake, so these never depend on a network or cost anything. |
| **The app in a browser** | `apps/web/e2e/*.spec.ts` | 79 | What a person does and sees: the reviewer walkthrough, every screen size, the frame of the app, installation, the intro. |

The split follows one idea: **test a decision where it is made.** Whether 39% counts as low adoption is a rule, so it is tested as a rule, in milliseconds. Whether the page scrolls on a phone can only be known in a browser, so it is tested there.

To run them:

```bash
npm test          # the rules and the AI guard (60 tests, about two seconds)
npm run e2e       # the app in a browser (79 tests, about a minute)
```

The browser tests also run against the deployed site: `E2E_BASE_URL=https://… npm run e2e`.

---

## 1. Rules (`packages/domain/test/domain.test.ts`)

### Seeded cases

The brief gives six accounts and says no ordering is prescribed. These tests pin down the ordering the product chose, so a change to a rule that silently reshuffles the six is caught.

| Test | What it proves | Why it is there |
|---|---|---|
| gives each of the six accounts the status its evidence supports | Cove, Ember and Beacon are *Act now*; Drift is *Needs information*; Atlas and Field are *On track*. | This is the product's answer to the brief in one assertion. If any rule changes, this says which account moved. |
| does not treat the largest contract as at risk | Atlas has no risk signal and is never a candidate for an intervention. | The brief: "a valuable account is not necessarily at risk". |
| suggests two accounts from those with evidence, not the two largest contracts | The suggestion is Cove and Ember; the two largest contracts are Atlas and Cove. The test asserts both lists, so the difference is visible. | The brief: explain the allocation "without simply selecting the two largest contracts". |
| keeps Beacon visible as a candidate and explains why it is not suggested | Beacon is listed, marked not suggested, and its explanation invites the manager to overrule. | Beacon has the strongest evidence and the smallest contract. Ranking it last is the known weakness of the rule, so the product must say so and not hide it. |

### Missing usage

| Test | What it proves | Why it is there |
|---|---|---|
| reports unknown adoption as a gap, never as a low-adoption concern | Drift's unknown adoption produces a gap and no risk signal. | The brief: "missing adoption is not zero usage". |
| treats a real 0% reading differently from an unknown one | An account at a measured 0% is *Act now*; the same account with adoption unknown is *Needs information*. | The two are easy to confuse in code (both "falsy"). This is the test that would fail if someone wrote `adoption ?? 0`. |
| does not let a missing reading hide an observed risk | Unknown adoption plus an unreachable sponsor is still *Act now*, and the gap is still listed. | The opposite mistake: treating "we lack data" as a reason to wait when something else is plainly wrong. |

### Conflicting signals

| Test | What it proves | Why it is there |
|---|---|---|
| keeps Cove in act now even though adoption and sponsor are healthy | Two good readings do not cancel one open critical issue; exactly one risk rule matches. | The brief: "conflicting signals must remain visible". A scoring model would average these away. |

### Rule boundaries

Thresholds are assumptions, and an assumption is only honest if its edge is exact. Each test checks the last value on one side and the first on the other.

| Test | What it proves | Why it is there |
|---|---|---|
| low adoption: 39% matches, 40% does not | "Below 40%" means strictly below. | The brief asks to check "the important rule/calculation boundaries". An off-by-one here changes an account's status. |
| adoption drop: 20 points matches, 19 does not | A fall of exactly 20 points counts as a drop. | Same. |
| action window: 30 days is inside, 31 is outside | A renewal 30 days away is *Act now*; 31 days away is *Watch*. | Same. Drift sits exactly on this edge in the seeded data. |
| a resolved issue is not a concern | Field's resolved issue produces no risk signal. | Otherwise an account would stay flagged for a problem that is over. |
| rejects impossible calendar dates | 30 February is not a date; 5 December is. | Follow-up dates come from a text input. A lenient date parser would roll 30 February into March without saying so. |

### Incomplete and invalid plans

| Test | What it proves | Why it is there |
|---|---|---|
| requires an intervention, an owner and a follow-up date | Leaving all three out reports all three, each on its own field. | The brief: "Save an intervention, owner and next follow-up date" and "check an incomplete plan". |
| requires the question when more information is needed | An information request with no question is refused. | "More information" with nothing asked is not a plan. |
| accepts a follow-up on the renewal date and rejects the day after | The renewal day itself is allowed; one day later is not. | A follow-up after the renewal cannot influence it. Boundary checked on both sides. |
| accepts a follow-up on the sample day and rejects the day before | Today is allowed; yesterday is not. | A follow-up in the past is a mistake, not a plan. |
| does not save a rejected plan | A draft that fails validation leaves the state untouched. | Validation that warns but saves anyway is worse than none. |
| warns, without blocking, when the intervention does not fit the problem | Choosing an adoption session for Cove (a support problem) gives a warning and no error. | The brief: "an unhappy account does not automatically justify the same intervention as an adoption problem". It is a warning, not a block, because the manager may know something the signals do not. |
| warns when an intervention is planned for an account with no risk signal | Planning an intervention on Atlas warns that nothing backs it. | Spending one of a few interventions with no evidence should be a conscious choice. |

### The week's interventions

| Test | What it proves | Why it is there |
|---|---|---|
| blocks a third intervention and names the two that hold the slots | With two committed, a third is refused and the message names Cove and Ember. | The limit is the constraint the whole tool exists for. A refusal that does not say who holds the interventions leaves the manager stuck. |
| still allows an information request, which does not use a slot | With both interventions committed, Drift can still get an information request. | Finding out is cheap. If it used an intervention, managers would stop asking. |
| lets an existing intervention be edited without counting it twice | Editing Cove's plan when both are committed is allowed. | A naive count would treat the edit as a third intervention and refuse it. |
| frees the slot when a plan is removed | Removing a plan gives one intervention back. | Otherwise a changed mind would cost an intervention for the week. |
| gives each intervention its own slot and reuses a freed one | Slots are numbered; a freed slot is the next one used; editing keeps the slot. | The token animation in the interface follows these numbers. If two plans shared one, two tokens would share an identity. |
| starts at two and can be raised, which opens a slot and a suggestion | At three, Beacon becomes suggested. | The brief says two "this week". The limit is data, so changing it must change the suggestions. |
| cannot be lowered below what is already committed | With one committed, zero is refused, with a message. | Otherwise the count would read "1 of 0". |
| at zero, refuses an intervention and still takes an information request | A week with no interventions still allows asking. | A week when the manager is away is real; the tool should stay useful. |
| renumbers slots when lowered, so no plan points at a slot that is gone | After lowering from three to one, the remaining plan holds slot 0. | Found by reasoning about the previous test: a plan left in slot 2 of a one-slot week would draw a token that does not exist. |
| rejects a capacity of -1, 1.5 and 5 | Three tests: negative, fractional and above the maximum are refused. | The value arrives from a control, but the rule is enforced where the data lives, not only in the interface. |

### An update that changes the attention status

| Test | What it proves | Why it is there |
|---|---|---|
| moves Cove from act now to on track when the critical issue is resolved, and records both ends | The status changes, and the activity entry carries "from" and "to" and a plain summary. | The brief: "Update a signal or resolve a concern, make the resulting state understandable". Both ends on the record is what makes "why did this move?" answerable later. |
| marks the saved plan as stale once its evidence is gone | A plan to escalate an issue is flagged once the issue is resolved. | A plan outliving its reason keeps an intervention tied up for nothing. |
| moves Drift to act now when the recovered reading turns out to be low | Unknown adoption becoming 25% moves Drift from *Needs information* to *Act now*. | The other direction of change: information arriving can raise attention as well as lower it. |
| records no status change when the status stays the same | Atlas going from 85% to 82% logs the update with no status change. | A log that reports a "change" every time anything is edited is a log nobody reads. |
| uses the previous reading as the comparison point for the drop rule | Atlas going from 85% to 60% triggers the drop rule, and being 45 days out it becomes *Watch*, not *Act now*. | Shows the drop rule works on updates, and that the action window still applies. |
| rejects an adoption reading of -1, 101 and NaN | Three tests: out of range and not-a-number are refused. | The brief asks to check invalid input. |

### Hypotheses

| Test | What it proves | Why it is there |
|---|---|---|
| never change the attention status | Recording "the champion is about to leave" on Atlas leaves it *On track*. | The brief: "distinguish a risk signal, a hypothesis and an agreed plan". This is that distinction as an executable fact: an opinion cannot move the queue. It is also what keeps AI drafts harmless. |

### Coverage metric

| Test | What it proves | Why it is there |
|---|---|---|
| counts only accounts in the window that need attention | The denominator is 4 (Cove, Ember, Beacon, Drift), not 6. | Counting healthy accounts would inflate the figure. |
| counts a fitting plan and ignores one that does not fit the evidence | A fitting plan on Cove counts; an ill-fitting one on Ember does not. | The metric says "evidence-backed". Without this, any saved plan would raise it. |
| counts an information request on an account with a missing reading | Drift's information request counts. | Asking is the right action for Drift, so the metric must not punish it. |

---

## 2. AI guard (`apps/api/test/api.test.ts`)

The AI feature is optional, and a hypothesis cannot change a status. These tests cover the one way it could still do harm: putting something on screen that the account's facts do not support.

### Grounding

| Test | What it proves | Why it is there |
|---|---|---|
| keeps a hypothesis that rests on an observed reading | A well-formed draft passes. | The control case: the filter must not reject everything. |
| drops a hypothesis that names no reading | A draft with no basis is removed. | A claim with nothing behind it is exactly what the product separates out. |
| drops a hypothesis that rests only on unknown readings | For Drift, "usage may have fallen" is removed. | The brief: "do not turn missing information into a fabricated fact". A model asked about a blank will happily fill it. |
| keeps a hypothesis that mixes an unknown reading with an observed one | A draft that leans on one real reading is kept. | Makes the previous rule precise: it is "only unknown" that is refused, not "mentions an unknown". |
| drops a number that is not in the account facts, and allows the ones that are | "Dropped to 45%" is removed; "80% adoption" and "21 days" pass. | An invented figure looks like evidence. This is the cheapest reliable check for invention. |
| removes duplicates and keeps at most three | Repeats are removed and the list is capped. | The interface promises up to three drafts. |

### Prompt facts

| Test | What it proves | Why it is there |
|---|---|---|
| spells out an unknown reading and never prints a number for it | The text sent to the model says "adoption: unknown (usage reporting failed)" and never a digit. | The model can only respect "unknown" if it is told so in words. |

### The endpoint

| Test | What it proves | Why it is there |
|---|---|---|
| returns only grounded drafts | The filter is actually applied on the way out. | The filter working in isolation is not the same as it being wired in. |
| answers a repeat request from the cache without calling the model | The second identical request costs nothing. | The site is public and each call costs money. |
| rejects a malformed body | Bad input gets a 400 and the model is not called. | Anything reaching the model should have been validated first. |
| rate limits a caller who keeps asking about different readings | The third distinct request in a window gets a 429. | The cache alone is bypassed by varying the input; this is the second line of cost control. |
| answers 503 when no key is configured or the model is down | Both cases give a clean "unavailable". | The interface shows "AI drafts are unavailable" and carries on. The core workflow must never depend on this service. |

### The model adapter

| Test | What it proves | Why it is there |
|---|---|---|
| parses a well-formed reply | The happy path. | Control case. |
| returns nothing when the reply is blocked, cut off or malformed | Four bad replies each yield an empty list, not an exception. | A model's output format is a request, not a guarantee. |
| falls back to the next model when the first one is overloaded | A 503 from the first model leads to a call to the second. | Written after a real failure: the first model chosen answered 503 for minutes at a time during development. |
| maps quota and server errors to typed errors | 429 and 500 become distinct errors. | So the endpoint can tell "slow down" from "unavailable". |

---

## 3. The app in a browser (`apps/web/e2e`)

### The reviewer walkthrough (`walkthrough.spec.ts`)

| Test | What it proves | Why it is there |
|---|---|---|
| the queue separates value, evidence and missing information | Three accounts in *Act now*; Atlas in *On track*; Drift shown as needing information with adoption "Unknown"; the suggestion marked on the right rows. | The brief's first step: "open an account queue… understand why particular accounts may deserve attention now". |
| compare Cove and Drift, record both plans, and find them after a reload | The whole core workflow: Cove's conflicting signals are both on screen; an empty plan is refused; an ill-fitting choice warns; a date past renewal is refused; a good plan saves and shows its evidence; Drift opens on "more information needed" and saves without using an intervention; after a reload both are still there. | The brief asks for exactly this walkthrough: "comparing Cove and Drift, recording a plan and reloading". It is automated so that it stays true. |
| resolving the issue changes the status and flags the plan | Mark resolved moves Cove to *On track*, flags the plan, records the change in History, and moves the row. | The brief: "an update that changes the account's attention status". |
| a recovered reading can move an account into act now | 140% is refused; 25% moves Drift to *Act now*. | Invalid input and a status change, through the real form. |
| the third intervention is refused, naming the limit | With two committed, Beacon's panel says so and the form refuses to save. | The "meaningful exception" the brief asks for, seen end to end. |
| the account owner view records follow-through on a saved plan | The owner marks a plan followed through with a note; the manager sees both on the account. | The brief's second actor, "simulated in the same app" and labelled as a simulation. |
| a search with no match shows an empty state that can be cleared | "No accounts match", the search kept in the address, and a button that restores the list. | The brief: "handle no matching accounts". |
| the core flow works with the keyboard alone | Open an account, open the plan, choose, set a date and save without a mouse; focus lands on the account name. | The brief: "keyboard-accessible actions". |
| unreadable saved data is replaced by the sample, and the app says so | Corrupt storage yields the seed and a visible notice. | Storage is the only persistence. Failing silently, or crashing, on data from an older version would be the worst way to meet "retain changes after reload". |

### The frame (`walkthrough.spec.ts`, continued)

| Test | What it proves | Why it is there |
|---|---|---|
| on a narrow screen the queue and the account are separate pages | At 390 px the queue and the account are two screens with a way back, and nothing is wider than the screen. | A defect was found here: the header was wider than a phone. |
| the app fills the screen and the page itself never scrolls | At desktop size all three panels are in view, and opening the guide does not make the page taller. | The interface is meant to work as one screen; this is that claim, checked. |
| on an iPhone 15 (installed) every screen fits… | At 393×852, no overflow in either direction on the queue, three accounts, each tab, and the owner view; every filter fully visible. | Written after the page was found to be 140 px too tall and 8 px too wide on a phone. |
| on an iPhone 15 (in the browser) every screen fits… | The same at 393×659, the height left inside Safari. | The shorter height is the harder case, and the one most people see first. |
| the tray in the header is never cut at 393px… | With two and with four interventions, every token and the count are inside the tray. | Written after the count was found cut off ("0 of 2 comm…"). |
| the tray in the header is never cut at 360px… | The same on a narrower Android phone. | That is where it was worst. |
| on a phone the three panels are tabs and forms rise as a drawer | One panel at a time; the plan form is full width and rests on the bottom edge. | Confirms the phone layout is a designed layout, not a squeezed desktop. |
| on a tablet the account header is compact and nothing in it overlaps | At 1024×768 no two parts of the account header share space. | Written after the History button was found sitting on top of the timeline at tablet width. |

### Every size (`layout.spec.ts`)

| Test | What it proves | Why it is there |
|---|---|---|
| nothing breaks at *W*×*H* (46 tests) | For 23 widths from 320 to 1920 px, at 640 and 900 px tall, on the queue, an account (each tab, with and without a plan), the plan form and the owner view: the page does not scroll; siblings in a row do not overlap; no control has its text cut off; nothing sticks out of its card. | The tests above each guard one size where a defect was found. This one asks the general question, so the next defect is found by the suite and not by a person. On its first run it found one: at 961 px, just above the phone breakpoint, the desktop header overflowed by 56 px. The widths include the values on either side of each breakpoint (960/961, 1240/1241, 1280/1281) because that is where layouts break. |

### The app (`app.spec.ts`)

| Test | What it proves | Why it is there |
|---|---|---|
| the theme can be switched and the choice survives a reload | Light to dark changes the page's colour and is remembered. | A setting that resets is a setting people stop using. |
| with no choice stored, the theme follows the system | A system set to dark gets the dark theme. | The default should be the person's own default. |
| this week's capacity can be changed, and the suggestions follow | Raising it to three makes Beacon suggested; a change made inside the open sheet starts no page transition; it cannot go below what is committed. | The middle assertion guards a defect that was found: changing the limit with its sheet open painted the queue over the sheet. |
| a sheet closes with Escape, with the X and with a click outside | All three ways close it. | Each is what some person will try first. |
| a status filter shows only its accounts and keeps its place in the address | One account under *Needs information*; the filter is in the URL; "All" restores six. | Filters in the URL survive a reload and can be shared. |
| on a phone the tab bar stays put, and a drawer can be pulled down to close | The tab bar's position is identical before and after changing view; dragging a drawer's header down closes it. | The tab bar used to flicker during transitions. Pull-to-close is how drawers are closed on a phone. |
| the app can be installed and opens with no network | The manifest is standalone with a maskable icon; every icon loads; with the network off, an account still opens with its data. | "Installable" and "works offline" are claims; this is the evidence. It also caught a real fault: a deploy where the manifest link pointed at a file that did not exist. |
| actions are answered with a moment drawn in the mark's shapes | Committing shows the shock wave and the mark "beats"; the moment clears itself; resolving shows the closing ring; a recovered reading sheds its hatching. | The moments are derived in one place from the action. This checks the right one appears for each action, and that it does not linger. |
| with reduced motion there are no moments | With the system set to reduce motion, the plan saves and no moment is drawn. | Motion is an addition, never a requirement. |
| on a phone the guide is one tidy column, and sheets never stack | The guide's three opening cards are aligned and equal; opening the guide from another drawer leaves exactly one open. | Both were defects: the cards were misaligned inside a stray box, and one drawer opened over another. |
| when the browser offers to install, a card offers it, and "Not now" is remembered | The card appears on the browser's signal, calls the browser's own prompt, and stays away after being declined. | An install prompt that nags is worse than none. |
| the manifest carries presentation images for wide and narrow screens | Five images of each kind, one size per kind, each with a label, each served as a PNG. | Browsers ignore the images if the sizes within a kind differ. |

### The intro (`intro.spec.ts`)

| Test | What it proves | Why it is there |
|---|---|---|
| the intro plays by itself, once | It is on screen at load with no button, ends on its own, and does not return on a reload. | It must never stand between a returning visitor and the app. |
| a tap or a key skips the intro, and it can be replayed from the guide | Escape and a click both end it at once; the guide brings it back. | Nobody should be made to wait for an animation. |
| people who ask for reduced motion never see the intro | With the system setting on, the app opens directly. | Same principle as the moments. |
| the installed app plays the intro on every launch, but not on a reload | Two separate launches each show it; a reload within a launch does not; having seen it in a browser tab does not silence the installed app. | An installed app opens with its splash each time, but repeating it on every reload would be a nuisance. |

---

## What these tests do not tell you

- **Whether it looks or sounds right.** Tests check structure: which gesture appears, what stays in place, what fits. How an animation feels, whether the dark theme is pleasant, and whether the intro's sound is good are judgements only a person can make.
- **Whether it works for someone using a screen reader.** Roles and names are in place, and the tests find controls by them, which is a weak proxy. No screen reader was run.
- **Anything about browsers other than Chromium.**
- **Whether the AI drafts are any good.** The guard is tested with a fake model. The real model was run once against the six seeded accounts, which is a smoke test.
- **Whether the rules are right.** The tests prove the product does what its rules say. They cannot prove that a 30-day window or a 40% line is the correct choice; that needs real renewal outcomes.

## The recorded walkthrough

`apps/web/scripts/make-walkthrough.mjs` performs the reviewer walkthrough on the deployed app at the pace of a person and records the screen. It is not counted among the 139 tests, but it is one: each of its ten steps asserts what the brief asks for (the queue, conflicting signals, missing data that is not zero, validation, a saved plan beside its evidence, the information request, persistence after a reload, the state change when a concern is resolved, the refused third intervention, the no-match state, the simulated second actor) and the script stops at the first one that fails. A finished recording is therefore evidence that the deployed app, not only a local build, does all of it.
