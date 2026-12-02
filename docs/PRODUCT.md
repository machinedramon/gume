# Gume, explained

This page is for someone evaluating the prototype. It says what the product is for, how it is meant to be used, and why it looks and moves the way it does. It is not shown to the people who would use the app; the app's own **Guide** covers only how to read and operate it.

For the brief checked line by line, see [BRIEF.md](BRIEF.md). For setup, architecture and tests, see the [README](../README.md).

## What it is for

A customer-success manager looks after about forty accounts that pay a yearly subscription. In a given week she has time to step in personally on only a few of them; in the brief's scenario, two. Today the facts she needs are in three spreadsheets: renewal dates, product usage and support notes.

Two mistakes come naturally in that position. One is to go to the largest contract, whether or not anything is wrong there. The other is to treat every worrying sign the same way, when a product bug, falling usage, a silent sponsor and an unapproved budget each call for something different.

Gume puts the three spreadsheets in one place and keeps three questions apart for each account:

1. **What is it worth?** The contract value.
2. **What do we know?** What was observed, and, just as important, what nobody knows.
3. **What can be done?** An action that fits the problem, with an owner and a date before the renewal.

It then helps her decide where the week's interventions go, write down what was agreed, and see that record change when the facts change.

It does not predict which accounts will cancel, and it does not claim to prevent cancellation. What it changes is that the decision is explicit, has reasons attached, and is recorded.

## How it is used

1. **She opens the queue.** Accounts are grouped by status. An account with an observed problem and a near renewal is in *Act now*. An account with missing readings is in *Needs information*: not at risk, and not healthy either. An account that is fine is *On track*, however large its contract.
2. **She reads an account.** The header says who it is, how long until renewal, and why it has its status, in plain sentences. Below are three panels: what was observed, what someone thinks it means, and what was agreed.
3. **She decides.** She commits one of the week's interventions to the account, choosing the one that fits the problem, with an owner and a follow-up date. Or, if she does not know enough, she records what must be found out, which does not use an intervention.
4. **The owner follows through.** The account owner sees the plan and records what happened. In the prototype this second person is simulated on one page.
5. **The facts change.** A reading is updated or an issue is resolved; the status is recalculated; the account says what changed and why; and a plan whose reasons are gone is flagged.

## Why it looks the way it does

The first design was clean and generic. The identity that replaced it is built from the product's own idea, so that what is on screen carries information.

### The name

*Gume* is Portuguese for the cutting edge of a blade, the fine line where something is separated from something else. It is said "GOO-meh". The product draws that line between what is known and what is not, and between the accounts that get one of the week's interventions and those that do not.

### The mark

Two shapes that overlap by a quarter: a vermilion disc and a dashed ring.

- **The disc is a decision made.** In the app it is the intervention token.
- **The dashed ring is what is still open:** a reading nobody has, a hypothesis nobody verified, an intervention not yet placed.
- **They overlap, and stay two shapes.** Every decision is made next to something still unknown, so the two touch. They never become one shape, because telling what is decided from what is open is the product's job.

### The same vocabulary everywhere

| On screen | Meaning |
|---|---|
| **Solid** | Observed: a reading that exists. |
| **Hatched or dashed** | Unknown or unverified: a missing reading, a hypothesis, an AI draft. |
| **Filled** | Agreed: a saved plan, a follow-up date. |
| **Vermilion, the only colour** | Needs the manager's decision: a risk signal, an *Act now* account, an intervention. Contract value is never coloured. |
| **Token** | One of the week's interventions. Tokens wait in the tray in the header; committing one moves it onto the account's row and leaves an empty socket in the tray. |
| **Runway** | The time before renewal, drawn to the same scale on every account: the action window as a darker stretch, the renewal as a dot, the plan's follow-up as a bar. |
| **Evidence strip** | The four readings in fixed columns on every row, so a long queue can be scanned downwards. |

### One screen

The app fills the screen and the page never scrolls. On a wide screen the queue, the account header and the three panels are visible at once. Everything secondary (the plan form, a reading's editor, the history, the guide, the week's limit) opens in a sheet: a centred dialog on a wide screen, a drawer rising from the bottom on a phone. On a phone the three panels become tabs and the views move to a tab bar.

### Motion that says what happened

When something that matters happens, the interface answers with one gesture made from the mark's two shapes, and the mark in the header moves with it.

| What happened | What is drawn | Why |
|---|---|---|
| An intervention is committed | The token flies from the tray to the account, and a small shock wave goes out where it lands. | A decision landed. |
| An information request is recorded | A dashed ring goes out, turning. | A question was sent out; nothing is decided. |
| A missing reading becomes known | The hatching is swept off the reading. | "We do not know" became "we know". |
| The account enters *Act now* | A vermilion ring pulses on the status. | A decision is now waiting. |
| The account leaves *Act now* | A ring closes in and disappears. | The tension is gone. |
| A plan is removed | The token returns to the tray and a dashed ring settles where it was. | The slot is open again. |
| The owner follows through | A solid ring. | What was agreed was carried out. |
| The AI is drafting | The dashed ring turns. | Still open: a draft is not yet even a hypothesis. |

Other motion has a job too. The header and the phone's tab bar never move, so there is always a fixed frame. The marker of the current view slides between tabs. Rows glide to their new group when a status changes, and grow in or shrink out when a filter changes.

Every moment is decided in one place in the code, from the action and the state before and after it. None of this motion is shown to people whose system asks for reduced motion.

### The intro

On the first visit in a browser, and on every launch of the installed app, for about two seconds, the mark acts out its meaning: the ring and the disc rush together; when they meet, an open question has become a decision; the wave that goes out is that decision's reach, because committing one of a few interventions changes what is left for every other account. Then the name appears.

The sound, a short riser and a boom, is synthesised in the browser; no audio file is downloaded, and the animation is driven frame by frame by how loud that sound is. Browsers only let a page make sound after the person has interacted with it, so on a first visit the intro often runs in silence with the same motion. A tap or any key skips it, and it is never shown under reduced motion.

### An app, not a page

- **Two themes.** It follows the system until the person chooses, and remembers the choice.
- **Installable.** It can be added to a phone or a desktop and opens with no network. The data is kept in the browser, so everything except the AI drafts works offline. When the browser says installing is possible, a small card offers it; on an iPhone, where the browser has no such offer, the card shows the two taps instead. "Not now" is respected for two weeks.
- **A listing, like a store's.** The browser's install dialog shows presentation images from the app's manifest: five for wide screens (desktop and tablet) and five for phones. Each is a real screenshot of the running app, fitted into a drawn laptop, tablet or phone and set on a designed frame, produced by `apps/web/scripts/make-store-shots.mjs`, so they can be regenerated whenever the app changes. The web manifest has only those two kinds of screen; a tablet gets the wide set.
- **The installed app opens with the intro on every launch**, the way an app opens with its splash; a reload inside the same launch does not repeat it. In a browser tab it plays only on the first visit. The installed app is also where sound is most likely to be allowed.
- **A phone screen that fits.** On an iPhone 15 every screen fits without the page scrolling or anything being cut.

## What was not verified by a person

The tests check structure: which gesture appears, what stays in place, what closes, what fits. They cannot say whether the motion feels right, whether the sound is good, or whether the dark theme is pleasant. Those are judgements only a person looking at it can make.

## The film

[A thirty-second film](https://renewal.206-183-130-64.sslip.io/media/gume-film.mp4) tells the same story as the product, in the order a manager lives it: an alarm clock on Monday at six, forty accounts and two interventions, facts scattered over three spreadsheets, the three questions kept apart, one decision committed with an owner and a date, a missing reading that is not treated as zero, and the mark.

It is composed, not screen-recorded. `apps/web/scripts/make-film.mjs` takes real screenshots of the running app, moves them as layers on a timeline and photographs each of the 900 frames, so the film is exact and can be made again after any change to the product. The narration is a Gemini text-to-speech voice, and each line is transcribed back and compared with the script before it is used. The music (twelve bars at 96 beats a minute, which is thirty seconds exactly), the alarm and the other sounds are synthesised in the same script; nothing in it is stock material.
