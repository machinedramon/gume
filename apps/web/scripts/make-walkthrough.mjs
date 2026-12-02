/**
 * Records the reviewer walkthrough from the README as a video, on the real
 * app: by default the deployed one. Unlike the film, this is a plain screen
 * recording. Every step is also an assertion, so a recording that finishes
 * is a walkthrough that passed; if a step fails, the script stops there.
 *
 *   FFMPEG=/path/to/ffmpeg node scripts/make-walkthrough.mjs [base URL]
 *
 * A caption at the bottom says which requirement of the brief is on screen.
 * The dot is the pointer, drawn because a recording has none.
 */
import { chromium, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'https://renewal.206-183-130-64.sslip.io';
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const work = join(process.env.VIDEO_WORK ?? tmpdir(), 'gume-walkthrough');
const output = fileURLToPath(new URL('../public/media/gume-walkthrough.mp4', import.meta.url));
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
mkdirSync(fileURLToPath(new URL('../public/media', import.meta.url)), { recursive: true });

const size = { width: 1440, height: 900 };
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, recordVideo: { dir: work, size } });
await context.addInitScript(() => {
  localStorage.setItem('gume/intro', 'seen');
  localStorage.setItem('gume/install-dismissed', String(Date.now()));
  // The caption and the pointer are redrawn on every page load from what was last shown.
  const draw = () => {
    if (document.getElementById('wt-cap')) return;
    const cap = document.createElement('div');
    cap.id = 'wt-cap';
    cap.style.cssText =
      'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:2147483647;max-width:1100px;padding:14px 26px;border-radius:16px;background:#16150f;color:#f1efe9;font:600 21px/1.35 system-ui,sans-serif;text-align:center;box-shadow:0 18px 40px -14px rgb(0 0 0 / .55);pointer-events:none';
    cap.innerHTML = sessionStorage.getItem('wt-cap') ?? '';
    cap.style.display = cap.innerHTML ? 'block' : 'none';
    const dot = document.createElement('div');
    dot.id = 'wt-dot';
    dot.style.cssText =
      'position:fixed;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:rgb(220 69 32 / .85);border:3px solid #fff;box-shadow:0 2px 8px rgb(0 0 0 / .35);z-index:2147483647;pointer-events:none;transition:transform .12s';
    const at = JSON.parse(sessionStorage.getItem('wt-dot') ?? '{"x":720,"y":450}');
    dot.style.left = `${at.x}px`;
    dot.style.top = `${at.y}px`;
    // Both live in the browser's top layer, or an open sheet would cover them.
    // The top layer is ordered by arrival, so they are shown again after each sheet opens.
    for (const el of [cap, dot]) {
      el.popover = 'manual';
      el.style.margin = '0';
      el.style.inset = 'auto';
      el.style.overflow = 'visible';
      document.body.append(el);
    }
    cap.style.left = '50%';
    cap.style.bottom = '26px';
    cap.style.border = '0';
    let sheets = -1;
    const raise = () => {
      const open = document.querySelectorAll('dialog[open]').length;
      if (open === sheets) return;
      sheets = open;
      for (const el of [cap, dot]) {
        if (el.matches(':popover-open')) el.hidePopover();
        el.showPopover();
      }
    };
    raise();
    setInterval(raise, 60);
    addEventListener('mousemove', (e) => {
      dot.style.left = `${e.clientX}px`;
      dot.style.top = `${e.clientY}px`;
      sessionStorage.setItem('wt-dot', JSON.stringify({ x: e.clientX, y: e.clientY }));
    }, true);
    addEventListener('mousedown', () => (dot.style.transform = 'scale(.7)'), true);
    addEventListener('mouseup', () => (dot.style.transform = ''), true);
  };
  if (document.body) draw();
  else addEventListener('DOMContentLoaded', draw);
});
const page = await context.newPage();

const pause = (ms) => page.waitForTimeout(ms);
/** Show a caption: the step, and the line of the brief it answers. */
const say = async (step, text, hold = 1700) => {
  await page.evaluate(
    ([s, t]) => {
      const html = `<span style="color:#ff8a66;margin-right:12px">${s}</span>${t}`;
      sessionStorage.setItem('wt-cap', html);
      const cap = document.getElementById('wt-cap');
      cap.innerHTML = html;
      cap.style.display = 'block';
    },
    [step, text],
  );
  await pause(hold);
};
/** Move the pointer to something, then click it, at a pace a person can follow. */
const click = async (target) => {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 22 });
  await pause(260);
  await target.click();
  await pause(520);
};
const type = async (target, text) => {
  await click(target);
  await target.pressSequentially(text, { delay: 22 });
  await pause(300);
};

const row = (name) => page.getByRole('link', { name: new RegExp(`^${name} `) });
const signals = page.getByRole('region', { name: 'Signals' });
const plan = page.getByRole('region', { name: 'Plan' });
const openPlan = () => click(plan.getByRole('button', { name: /Plan this account|Edit plan/ }));
const committed = (text) => expect(page.getByText(text)).toBeVisible();

/* 1 ─ The queue */
await page.goto(`${base}/`);
await expect(page.getByRole('region', { name: 'Act now' }).getByRole('link')).toHaveCount(3);
await say('1 · Queue', 'Six seeded accounts, grouped by the attention they need. Nothing to import or configure.', 2600);
await page.mouse.move(250, 640, { steps: 25 });
await expect(page.getByRole('region', { name: 'On track' }).getByRole('link', { name: /^Atlas / })).toBeVisible();
await say('1 · Queue', 'Atlas is the largest contract ($100,000) and sits in “On track”: value alone is not risk.', 2800);

/* 2 ─ Cove: conflicting signals */
await click(row('Cove'));
await expect(page.getByRole('heading', { name: 'Cove', level: 1 })).toBeVisible();
await expect(signals).toContainText('Risk signal: A critical support issue is open');
await say('2 · Inspect', 'Cove: 80% adoption and a positive sponsor, but a critical issue is open. Conflicting signals all stay visible.', 3400);

/* 3 ─ Drift: missing is not zero */
await click(row('Drift'));
await expect(signals).toContainText('This is not the same as 0% usage');
await say('3 · Missing data', 'Drift: adoption and sentiment are unknown. It is “Needs information”, not at risk and not healthy. Missing is not zero.', 3600);

/* 4 ─ Cove: validation, fit warning, save an intervention */
await click(row('Cove'));
await openPlan();
await say('4 · Decide', 'Saving an empty plan is refused, and each missing field is named.', 900);
await click(plan.getByRole('button', { name: 'Save plan' }));
await expect(plan).toContainText('Choose an intervention');
await expect(plan).toContainText('Set the next follow-up date');
await pause(1500);
await say('4 · Decide', 'An intervention that does not fit the evidence warns, without blocking.', 600);
await click(plan.getByRole('radio', { name: /Run an adoption recovery session/ }));
await expect(plan).toContainText('Check the fit');
await pause(1700);
await say('4 · Decide', 'The fitting one: escalate the support issue. A follow-up after the renewal date is refused.', 600);
await click(plan.getByRole('radio', { name: /Escalate the support issue/ }));
await expect(plan).not.toContainText('Check the fit');
await plan.getByLabel('Next follow-up date').fill('2027-01-15');
await click(plan.getByRole('button', { name: 'Save plan' }));
await expect(plan).toContainText('must be on or before the renewal date');
await pause(1600);
await plan.getByLabel('Next follow-up date').fill('2026-12-05');
await pause(500);
await click(plan.getByRole('button', { name: 'Save plan' }));
await expect(plan).toContainText('Plan saved');
await expect(plan).toContainText('A critical support issue is open · still observed');
await committed('1 of 2 interventions committed');
await say('4 · Saved', 'Intervention, owner and follow-up date are saved beside the evidence they rest on. 1 of 2 interventions is used.', 4200);

/* 5 ─ Drift: more information needed */
await click(row('Drift'));
await openPlan();
await expect(plan.getByRole('radio', { name: 'More information needed' })).toBeChecked();
await say('5 · More information', 'On Drift the form opens on “More information needed”. It uses no intervention.', 1400);
await type(plan.getByLabel('What needs to be found out?'), 'Get the last four weeks of usage from the data team.');
await plan.getByLabel('Next follow-up date').fill('2026-12-04');
await pause(400);
await click(plan.getByRole('button', { name: 'Save plan' }));
await expect(plan).toContainText('no slot used');
await committed('1 of 2 interventions committed');
await pause(2400);

/* 6 ─ Reload */
await say('6 · Persistence', 'Reloading the page…', 900);
await page.reload();
await expect(plan).toContainText('Get the last four weeks of usage');
await say('6 · Persistence', 'Both plans survive the reload. They are stored in this browser.', 1800);
await click(row('Cove'));
await expect(plan).toContainText('Escalate the support issue');
await expect(plan).toContainText('Dec 5, 2026');
await pause(1800);

/* 7 ─ Resolve the concern */
await say('7 · State change', 'Marking the support issue resolved…', 700);
await click(signals.getByRole('button', { name: 'Mark resolved' }));
await expect(page.getByRole('heading', { name: /Why this account is in “On track”/ })).toBeVisible();
await expect(plan).toContainText('This plan may no longer be needed');
await say('7 · State change', 'Cove moves from “Act now” to “On track”, and the saved plan is flagged as possibly no longer needed.', 3400);
await click(page.getByRole('button', { name: /History/ }));
await expect(page.getByRole('dialog', { name: 'Cove history' })).toContainText('Support updated: Open critical issue → Resolved critical issue');
await say('7 · State change', 'History records both ends of the change.', 2600);
await page.keyboard.press('Escape');
await pause(700);

/* 8 ─ The limit: a meaningful exception */
await say('8 · Exception', 'Two interventions a week. Cove holds one; Ember takes the second.', 900);
await click(row('Ember'));
await openPlan();
await click(plan.getByRole('radio', { name: /Support the budget approval/ }));
await plan.getByLabel('Next follow-up date').fill('2026-12-04');
await click(plan.getByRole('button', { name: 'Save plan' }));
await expect(plan).toContainText('Plan saved');
await committed('2 of 2 interventions committed');
await pause(1800);
await click(row('Beacon'));
await expect(plan).toContainText('Both interventions for this week are committed');
await say('8 · Exception', 'A third, on Beacon, is refused: the message names who holds the two interventions and the ways out.', 1200);
await openPlan();
await expect(plan).toContainText('No intervention left this week');
await pause(3200);
await page.keyboard.press('Escape');
await pause(600);

/* 9 ─ No match */
await say('9 · No match', 'A search with no match shows an empty state that can be cleared.', 700);
await type(page.getByLabel('Search accounts by name or owner'), 'zzz');
await expect(page.getByText('No accounts match')).toBeVisible();
await pause(1700);
await click(page.getByRole('button', { name: 'Clear search and filters' }));
await expect(row('Cove')).toBeVisible();
await pause(700);

/* 10 ─ The simulated second actor */
await click(page.getByRole('link', { name: /Account owner/ }));
await expect(page.getByText('This view is a simulation')).toBeVisible();
await say('10 · Second actor', 'The account owner view is a labelled simulation. The owner records follow-through on a saved plan.', 2600);
await type(page.getByLabel('What happened').first(), 'Engineering committed to a fix by Friday.');
await click(page.getByRole('button', { name: 'Mark as followed through' }).first());
await pause(2200);
await say('Done', 'Every step above was also checked by the script that recorded it.', 2600);

await context.close();
await browser.close();

const recording = join(work, readdirSync(work).find((file) => file.endsWith('.webm')));
execFileSync(
  ffmpeg,
  // The first moments are the blank page before the app loads.
  ['-y', '-hide_banner', '-loglevel', 'error', '-ss', '0.8', '-i', recording, '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '30', '-an', '-movflags', '+faststart', output],
  { stdio: 'inherit' },
);
console.log(output);
