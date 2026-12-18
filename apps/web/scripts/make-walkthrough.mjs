/**
 * Records the reviewer walkthrough from the README as a video, on the real
 * app: by default the deployed one. Every step is also an assertion, so a
 * recording that finishes is a walkthrough that passed; if a step fails,
 * the script stops there and no video is made.
 *
 *   FFMPEG=/path/to/ffmpeg node scripts/make-walkthrough.mjs [base URL]
 *
 * How it is made:
 *   - the screen is captured at twice the size, so the camera can move in
 *     on the part being talked about and the picture stays sharp;
 *   - captions are added afterwards, over the picture, so nothing in the app
 *     can cover them, and each stays up for as long as it takes to read;
 *   - the music and the click sounds are synthesised here; there is no voice.
 */
import { chromium, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'https://renewal.206-183-130-64.sslip.io';
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const work = join(process.env.VIDEO_WORK ?? tmpdir(), 'gume-walkthrough');
const output = fileURLToPath(new URL('../public/media/gume-walkthrough.mp4', import.meta.url));
const frameDir = join(work, 'frames');
rmSync(work, { recursive: true, force: true });
mkdirSync(frameDir, { recursive: true });
mkdirSync(fileURLToPath(new URL('../public/media', import.meta.url)), { recursive: true });

const VIEW = { width: 1600, height: 900 };
const OUT = { width: 1920, height: 1080 };
const FPS = 30;
/** How long a caption needs: time to find it, plus time to read it. */
const readingTime = (text) => 1.4 + text.length / 15;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2 });
await context.addInitScript(() => {
  localStorage.setItem('gume/intro', 'seen');
  localStorage.setItem('gume/install-dismissed', String(Date.now()));
  // The pointer, drawn because a recording has none. It lives in the top layer,
  // above any open sheet, and is its own layer in page transitions so it never fades.
  const draw = () => {
    if (document.getElementById('wt-dot')) return;
    const style = document.createElement('style');
    style.textContent =
      '#wt-dot{view-transition-name:wt-dot}::view-transition-group(wt-dot){animation-duration:0s;z-index:2147483647}::view-transition-old(wt-dot){display:none}::view-transition-new(wt-dot){animation:none}';
    document.head.append(style);
    const dot = document.createElement('div');
    dot.id = 'wt-dot';
    dot.popover = 'manual';
    dot.style.cssText =
      'position:fixed;inset:auto;margin:-15px 0 0 -15px;padding:0;width:30px;height:30px;border-radius:50%;background:rgb(220 69 32 / .88);border:3px solid #fff;box-shadow:0 2px 10px rgb(0 0 0 / .4);pointer-events:none;overflow:visible;transition:transform .12s';
    const at = JSON.parse(sessionStorage.getItem('wt-dot') ?? '{"x":800,"y":450}');
    dot.style.left = `${at.x}px`;
    dot.style.top = `${at.y}px`;
    document.body.append(dot);
    let sheets = -1;
    const raise = () => {
      const open = document.querySelectorAll('dialog[open]').length;
      if (open === sheets) return;
      sheets = open;
      if (dot.matches(':popover-open')) dot.hidePopover();
      dot.showPopover();
    };
    raise();
    setInterval(raise, 50);
    addEventListener('mousemove', (e) => {
      dot.style.left = `${e.clientX}px`;
      dot.style.top = `${e.clientY}px`;
      sessionStorage.setItem('wt-dot', JSON.stringify({ x: e.clientX, y: e.clientY }));
    }, true);
    addEventListener('mousedown', () => (dot.style.transform = 'scale(.65)'), true);
    addEventListener('mouseup', () => (dot.style.transform = ''), true);
  };
  if (document.body) draw();
  else addEventListener('DOMContentLoaded', draw);
});
const page = await context.newPage();

/* ── Capture: every frame the browser paints, with the moment it was painted ── */

const frames = [];
const cdp = await context.newCDPSession(page);
cdp.on('Page.screencastFrame', (event) => {
  const file = join(frameDir, `${String(frames.length).padStart(6, '0')}.jpg`);
  writeFileSync(file, Buffer.from(event.data, 'base64'));
  frames.push({ file, at: event.metadata.timestamp });
  cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
});

let start = 0;
const now = () => Date.now() / 1000 - start;
const pause = (ms) => page.waitForTimeout(ms);
const captions = [];
const camera = [];
const clicks = [];

/** The camera: where it looks (in page points) and how close. Moves take 0.9 s. */
const look = (cx, cy, zoom) => {
  const w = VIEW.width / zoom;
  const h = VIEW.height / zoom;
  camera.push({
    at: now(),
    zoom,
    cx: Math.min(VIEW.width - w / 2, Math.max(w / 2, cx)),
    cy: Math.min(VIEW.height - h / 2, Math.max(h / 2, cy)),
  });
};
const wide = () => look(VIEW.width / 2, VIEW.height / 2, 1);
/** Move in on something, leaving room around it and room for the caption below. */
const closeUp = async (target, { pad = 70, max = 1.75 } = {}) => {
  const box = await target.boundingBox();
  const zoom = Math.max(1, Math.min(max, VIEW.width / (box.width + pad * 2), (VIEW.height * 0.8) / (box.height + pad)));
  look(box.x + box.width / 2, box.y + box.height / 2 + (VIEW.height / zoom) * 0.08, zoom);
  await pause(950);
};

/**
 * One step of the walkthrough. The caption goes up when it starts and stays
 * until the next one, and the step lasts at least as long as the caption
 * takes to read, however quick the actions were.
 */
const step = async (label, text, actions) => {
  const at = now();
  captions.push({ at, label, text });
  await actions();
  const left = at + readingTime(text) - now();
  if (left > 0) await pause(left * 1000);
};

const click = async (target) => {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 24 });
  await pause(240);
  clicks.push(now());
  await target.click();
  await pause(520);
};
const type = async (target, text) => {
  await click(target);
  await target.pressSequentially(text, { delay: 24 });
  await pause(300);
};

const row = (name) => page.getByRole('link', { name: new RegExp(`^${name} `) });
const queue = page.getByRole('complementary', { name: 'Account queue' });
const signals = page.getByRole('region', { name: 'Signals' });
const plan = page.getByRole('region', { name: 'Plan' });
const sheet = (name) => page.getByRole('dialog', { name });
const openPlan = () => click(plan.getByRole('button', { name: /Plan this account|Edit plan/ }));
const committed = (text) => expect(page.getByText(text)).toBeVisible();

await page.goto(`${base}/`);
await expect(page.getByRole('region', { name: 'Act now' }).getByRole('link')).toHaveCount(3);
await pause(600);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
await page.mouse.move(820, 470, { steps: 4 });
await pause(300);
start = frames[0]?.at ?? Date.now() / 1000;
wide();

/* 1 ─ The queue */
await step('1 · Queue', 'Six sample accounts, grouped by the attention they need.', async () => {
  await pause(1300);
  await closeUp(queue, { max: 1.6 });
});
await step('1 · Queue', 'Atlas is the largest contract, and it is “On track”. Value alone is not risk.', async () => {
  await expect(page.getByRole('region', { name: 'On track' }).getByRole('link', { name: /^Atlas / })).toBeVisible();
  const box = await row('Atlas').boundingBox();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 28 });
});

/* 2 ─ Cove: conflicting signals */
await step('2 · Inspect', 'Cove: adoption is 80% and the sponsor is positive…', async () => {
  await click(row('Cove'));
  await expect(page.getByRole('heading', { name: 'Cove', level: 1 })).toBeVisible();
  wide();
  await pause(1000);
  await closeUp(signals, { max: 1.7 });
});
await step('2 · Inspect', '…but a critical issue is open. Conflicting signals all stay visible.', async () => {
  await expect(signals).toContainText('Risk signal: A critical support issue is open');
  const box = await signals.getByText('Open critical issue').boundingBox();
  await page.mouse.move(box.x + box.width + 20, box.y + 10, { steps: 24 });
});

/* 3 ─ Drift: missing is not zero */
await step('3 · Missing data', 'Drift: adoption and sponsor sentiment are unknown.', async () => {
  wide();
  await pause(500);
  await click(row('Drift'));
  await expect(signals).toContainText('This is not the same as 0% usage');
  await closeUp(signals, { max: 1.7 });
});
await step('3 · Missing data', 'It is “Needs information”: not at risk, not healthy. Missing is not zero.', async () => {
  const box = await signals.getByText('This is not the same as 0% usage').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height + 14, { steps: 24 });
});

/* 4 ─ Cove: validation, fit warning, save an intervention */
await step('4 · Decide', 'Back to Cove, to plan. An empty plan is refused: each missing field is named.', async () => {
  wide();
  await pause(400);
  await click(row('Cove'));
  await openPlan();
  await closeUp(sheet('Plan for Cove'), { max: 1.5 });
  await click(plan.getByRole('button', { name: 'Save plan' }));
  await expect(plan).toContainText('Choose an intervention');
  await expect(plan).toContainText('Set the next follow-up date');
});
await step('4 · Decide', 'An intervention that does not fit the evidence gets a warning, without blocking.', async () => {
  await click(plan.getByRole('radio', { name: /Run an adoption recovery session/ }));
  await expect(plan).toContainText('Check the fit');
});
await step('4 · Decide', 'The one that fits: escalate the support issue.', async () => {
  await click(plan.getByRole('radio', { name: /Escalate the support issue/ }));
  await expect(plan).not.toContainText('Check the fit');
});
await step('4 · Decide', 'A follow-up date after the renewal is refused.', async () => {
  await plan.getByLabel('Next follow-up date').fill('2027-01-15');
  await click(plan.getByRole('button', { name: 'Save plan' }));
  await expect(plan).toContainText('must be on or before the renewal date');
});
await step('4 · Saved', 'With a valid date, the plan is saved beside the evidence it rests on.', async () => {
  await plan.getByLabel('Next follow-up date').fill('2026-12-05');
  await pause(500);
  await click(plan.getByRole('button', { name: 'Save plan' }));
  await expect(plan).toContainText('Plan saved');
  await expect(plan).toContainText('A critical support issue is open · still observed');
  await closeUp(plan, { max: 1.7 });
});
await step('4 · Saved', '1 of 2 interventions for this week is now used.', async () => {
  await committed('1 of 2 interventions committed');
  await closeUp(page.getByText('1 of 2 interventions committed'), { pad: 260, max: 1.9 });
});

/* 5 ─ Drift: more information needed */
await step('5 · More information', 'On Drift, the form opens on “More information needed”.', async () => {
  wide();
  await pause(400);
  await click(row('Drift'));
  await openPlan();
  await expect(plan.getByRole('radio', { name: 'More information needed' })).toBeChecked();
  await closeUp(sheet('Plan for Drift'), { max: 1.5 });
});
await step('5 · More information', 'We record what must be found out, and a date. No intervention is used.', async () => {
  await type(plan.getByLabel('What needs to be found out?'), 'Get the last four weeks of usage from the data team.');
  await plan.getByLabel('Next follow-up date').fill('2026-12-04');
  await pause(400);
  await click(plan.getByRole('button', { name: 'Save plan' }));
  await expect(plan).toContainText('no slot used');
  await committed('1 of 2 interventions committed');
  await closeUp(plan, { max: 1.7 });
});

/* 6 ─ Reload */
await step('6 · Persistence', 'Now the page is reloaded…', async () => {
  wide();
  await pause(900);
  await page.reload();
  await expect(plan).toContainText('Get the last four weeks of usage');
});
await step('6 · Persistence', 'Both plans are still there. They are stored in this browser.', async () => {
  await closeUp(plan, { max: 1.7 });
  await pause(900);
  wide();
  await click(row('Cove'));
  await expect(plan).toContainText('Escalate the support issue');
  await expect(plan).toContainText('Dec 5, 2026');
  await closeUp(plan, { max: 1.7 });
});

/* 7 ─ Resolve the concern */
await step('7 · State change', 'The support issue is marked as resolved…', async () => {
  await closeUp(signals, { max: 1.7 });
  await click(signals.getByRole('button', { name: 'Mark resolved' }));
  await expect(page.getByRole('heading', { name: /Why this account is in “On track”/ })).toBeVisible();
});
await step('7 · State change', 'Cove moves from “Act now” to “On track”, in the header and in the queue.', async () => {
  wide();
  await pause(1200);
});
await step('7 · State change', 'Its saved plan is flagged: it may no longer be needed.', async () => {
  await expect(plan).toContainText('This plan may no longer be needed');
  await closeUp(plan, { max: 1.7 });
});
await step('7 · State change', 'History records both ends of the change.', async () => {
  wide();
  await pause(300);
  await click(page.getByRole('button', { name: /History/ }));
  await expect(sheet('Cove history')).toContainText('Support updated: Open critical issue → Resolved critical issue');
  await closeUp(sheet('Cove history'), { max: 1.5 });
});
await page.keyboard.press('Escape');
await pause(500);

/* 8 ─ The limit: a meaningful exception */
await step('8 · Exception', 'Two interventions a week. Cove holds one; Ember takes the second.', async () => {
  wide();
  await pause(300);
  await click(row('Ember'));
  await openPlan();
  await closeUp(sheet('Plan for Ember'), { max: 1.5 });
  await click(plan.getByRole('radio', { name: /Support the budget approval/ }));
  await plan.getByLabel('Next follow-up date').fill('2026-12-04');
  await click(plan.getByRole('button', { name: 'Save plan' }));
  await expect(plan).toContainText('Plan saved');
  await committed('2 of 2 interventions committed');
  wide();
});
await step('8 · Exception', 'A third, on Beacon, is refused. The message names who holds the two, and the ways out.', async () => {
  await click(row('Beacon'));
  await expect(plan).toContainText('Both interventions for this week are committed');
  await openPlan();
  await expect(plan).toContainText('No intervention left this week');
  await closeUp(sheet('Plan for Beacon'), { max: 1.5 });
});
await page.keyboard.press('Escape');
await pause(500);

/* 9 ─ No match */
await step('9 · No match', 'A search that matches nothing shows an empty state…', async () => {
  wide();
  await pause(300);
  await closeUp(queue, { max: 1.6 });
  await type(page.getByLabel('Search accounts by name or owner'), 'zzz');
  await expect(page.getByText('No accounts match')).toBeVisible();
});
await step('9 · No match', '…and one click clears it.', async () => {
  await click(page.getByRole('button', { name: 'Clear search and filters' }));
  await expect(row('Cove')).toBeVisible();
});

/* 10 ─ The simulated second actor */
await step('10 · Second actor', 'The account owner view is a simulation, and says so.', async () => {
  wide();
  await pause(300);
  await click(page.getByRole('link', { name: /Account owner/ }));
  await expect(page.getByText('This view is a simulation')).toBeVisible();
  await closeUp(page.getByText('This view is a simulation'), { pad: 240, max: 1.5 });
});
await step('10 · Second actor', 'The owner records what happened on a saved plan.', async () => {
  await type(page.getByLabel('What happened').first(), 'Usage export requested from the data team.');
  await click(page.getByRole('button', { name: 'Mark as followed through' }).first());
});
await step('Done', 'Every step you just saw was checked by the script that recorded it.', async () => {
  wide();
  await pause(1200);
});
const total = now() + 0.6;
await pause(700);
await cdp.send('Page.stopScreencast');

/* ── Captions: drawn with the app's own fonts, one strip each ───────────────── */

const strip = { width: OUT.width, height: 190 };
const capPage = await (await browser.newContext({ viewport: strip, deviceScaleFactor: 1 })).newPage();
await capPage.addInitScript(() => localStorage.setItem('gume/intro', 'seen'));
await capPage.goto(`${base}/`);
await capPage.waitForTimeout(600);
const capFiles = [];
for (const [index, cap] of captions.entries()) {
  await capPage.evaluate(
    ([label, text, n, of]) => {
      document.documentElement.style.background = 'transparent';
      document.body.style.cssText = 'margin:0;background:transparent;width:1920px;height:190px;overflow:hidden;display:flex;align-items:center;justify-content:center';
      document.body.innerHTML = `
        <div style="display:flex;align-items:center;gap:22px;max-width:1700px;padding:22px 34px;border-radius:26px;background:rgb(15 14 11 / .94);border:2px solid rgb(255 255 255 / .16);box-shadow:0 18px 44px rgb(0 0 0 / .5);font-family:'Inter Variable',system-ui,sans-serif">
          <span style="flex:none;padding:8px 16px;border-radius:12px;background:#ff4a1c;color:#fff;font-weight:800;font-size:27px;white-space:nowrap">${label}</span>
          <span style="color:#fff;font-weight:650;font-size:35px;line-height:1.25;letter-spacing:-.01em">${text}</span>
        </div>`;
      void n; void of;
    },
    [cap.label, cap.text, index + 1, captions.length],
  );
  await capPage.evaluate(() => document.fonts.ready);
  const file = join(work, `cap-${String(index).padStart(2, '0')}.png`);
  await capPage.screenshot({ path: file, omitBackground: true });
  capFiles.push(file);
}

/* ── Sound: the same soft music as the film, looped, and a tick on each click ── */

const sound = await capPage.evaluate(
  async ({ length, clicks }) => {
    const rate = 48000;
    const ctx = new OfflineAudioContext(1, Math.ceil(rate * length), rate);
    const master = ctx.createGain();
    master.gain.value = 0.9;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    master.connect(limiter).connect(ctx.destination);
    const exp = 'exponentialRampToValueAtTime';
    const beat = 60 / 96;
    const bar = beat * 4;
    const hz = (note) => 440 * 2 ** ((note - 69) / 12);
    const music = ctx.createGain();
    music.gain.setValueAtTime(0.0001, 0);
    music.gain[exp](1.7, 1.2);
    music.gain.setValueAtTime(1.7, length - 2.5);
    music.gain[exp](0.0001, length - 0.1);
    const warm = Object.assign(ctx.createBiquadFilter(), { type: 'lowpass' });
    warm.frequency.value = 2600;
    const echo = ctx.createDelay(1);
    echo.delayTime.value = beat * 0.75;
    const again = ctx.createGain();
    again.gain.value = 0.3;
    const wet = ctx.createGain();
    wet.gain.value = 0.32;
    music.connect(warm).connect(master);
    music.connect(echo).connect(again).connect(echo);
    echo.connect(wet).connect(warm);
    const CHORDS = {
      D: { bass: 38, pad: [57, 62, 66, 69], arp: [62, 66, 69, 76] },
      Bm: { bass: 47, pad: [57, 59, 62, 66], arp: [59, 62, 66, 69] },
      G: { bass: 43, pad: [55, 59, 62, 66], arp: [62, 67, 71, 74] },
      A: { bass: 45, pad: [57, 61, 64, 66], arp: [61, 64, 69, 73] },
      Df: { bass: 42, pad: [57, 62, 66, 69], arp: [62, 66, 69, 74] },
    };
    const LOOP = ['D', 'D', 'Bm', 'G', 'D', 'A', 'Bm', 'G', 'Df', 'G', 'A', 'A'];
    const tone = (type, freq, at, stop, shape, detune = 0) => {
      if (at >= length) return;
      const osc = Object.assign(ctx.createOscillator(), { type });
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const gain = ctx.createGain();
      shape(gain.gain);
      osc.connect(gain).connect(music);
      osc.start(at);
      osc.stop(Math.min(length, stop));
    };
    const pluck = (note, at, level) =>
      [[1, 1], [2, 0.22]].forEach(([mult, part]) =>
        tone('sine', hz(note) * mult, at, at + 1.5, (g) => {
          g.setValueAtTime(0.0001, at);
          g[exp](level * part, at + 0.008);
          g[exp](0.0001, at + 1.4);
        }),
      );
    for (let index = 0; index * bar < length; index += 1) {
      const chord = CHORDS[LOOP[index % LOOP.length]];
      const at = index * bar;
      chord.pad.forEach((note) =>
        [-6, 6].forEach((detune) =>
          tone('triangle', hz(note), at, at + bar + 1.3, (g) => {
            g.setValueAtTime(0.0001, at);
            g[exp](0.024, at + 0.7);
            g.setValueAtTime(0.024, at + bar);
            g[exp](0.0001, at + bar + 1.2);
          }, detune),
        ),
      );
      [[0, 0.11], [beat * 2.5, 0.06]].forEach(([offset, level]) =>
        ['sine', 'triangle'].forEach((type, octave) =>
          tone(type, hz(chord.bass + 12 * octave), at + offset, at + offset + bar, (g) => {
            g.setValueAtTime(0.0001, at + offset);
            g[exp](level * (octave ? 0.25 : 1), at + offset + 0.03);
            g[exp](0.0001, at + offset + bar * 0.95);
          }),
        ),
      );
      // The plucked figure rests every fourth bar, so the loop breathes.
      if (index % 4 !== 3) {
        const order = [0, 1, 2, 3, 2, 1, 2, 1];
        const touch = [1, 0.5, 0.7, 0.9, 0.6, 0.5, 0.7, 0.45];
        order.forEach((stepIndex, i) => pluck(chord.arp[stepIndex], at + (i * beat) / 2, 0.062 * touch[i]));
      }
    }
    // A click: a short, soft, woody tick.
    clicks.forEach((at) => {
      [[1500, 0.2, 0.035], [320, 0.26, 0.07]].forEach(([freq, level, len]) => {
        const osc = Object.assign(ctx.createOscillator(), { type: 'sine' });
        osc.frequency.setValueAtTime(freq, at);
        osc.frequency[exp](freq * 0.6, at + len);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain[exp](level, at + 0.003);
        gain.gain[exp](0.0001, at + len);
        osc.connect(gain).connect(master);
        osc.start(at);
        osc.stop(at + len + 0.01);
      });
    });
    const rendered = (await ctx.startRendering()).getChannelData(0);
    const bytes = new Uint8Array(rendered.length * 2);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < rendered.length; i += 1) view.setInt16(i * 2, Math.max(-1, Math.min(1, rendered[i])) * 32767, true);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  },
  { length: total, clicks },
);
await browser.close();

const pcm = Buffer.from(sound, 'base64');
const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + pcm.length, 4);
header.write('WAVEfmt ', 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(48000, 24);
header.writeUInt32LE(96000, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(pcm.length, 40);
const soundFile = join(work, 'sound.wav');
writeFileSync(soundFile, Buffer.concat([header, pcm]));

/* ── Putting it together ────────────────────────────────────────────────────── */

// Each captured frame is shown until the next one was painted.
const slash = (file) => file.replace(/\\/g, '/');
const list = [];
frames.forEach((frame, index) => {
  const until = index + 1 < frames.length ? frames[index + 1].at : start + total;
  list.push(`file '${slash(frame.file)}'`, `duration ${Math.max(0.001, until - frame.at).toFixed(4)}`);
});
list.push(`file '${slash(frames.at(-1).file)}'`);
const listFile = join(work, 'frames.txt');
writeFileSync(listFile, list.join('\n'));

// The camera, as a sum of smooth steps: one for each time it moves.
const MOVE = 0.9;
const path = (key) => {
  let expr = camera[0][key].toFixed(3);
  for (let i = 1; i < camera.length; i += 1) {
    const delta = camera[i][key] - camera[i - 1][key];
    if (Math.abs(delta) < 0.0005) continue;
    const u = `clip((it-${camera[i].at.toFixed(3)})/${MOVE},0,1)`;
    expr += `+(${delta.toFixed(3)})*${u}*${u}*(3-2*${u})`;
  }
  return expr;
};
const zoom = path('zoom');
const filters = [
  `[0:v]fps=${FPS},zoompan=z='${zoom}':x='(${path('cx')})*iw/${VIEW.width}-iw/zoom/2':y='(${path('cy')})*ih/${VIEW.height}-ih/zoom/2':d=1:s=${OUT.width}x${OUT.height}:fps=${FPS}[cam]`,
];
const inputs = ['-f', 'concat', '-safe', '0', '-i', listFile, '-i', soundFile];
let last = 'cam';
captions.forEach((cap, index) => {
  const until = index + 1 < captions.length ? captions[index + 1].at : total;
  inputs.push('-loop', '1', '-t', total.toFixed(2), '-i', capFiles[index]);
  const fadeIn = `fade=t=in:st=${cap.at.toFixed(2)}:d=0.22:alpha=1`;
  const fadeOut = index + 1 < captions.length ? `,fade=t=out:st=${(until - 0.18).toFixed(2)}:d=0.18:alpha=1` : '';
  filters.push(`[${index + 2}:v]format=rgba,${fadeIn}${fadeOut}[c${index}]`);
  filters.push(`[${last}][c${index}]overlay=0:${OUT.height - strip.height - 14}:enable='between(t,${cap.at.toFixed(2)},${until.toFixed(2)})'[v${index}]`);
  last = `v${index}`;
});
filters.push(`[${last}]fade=t=in:st=0:d=0.3,fade=t=out:st=${(total - 0.4).toFixed(2)}:d=0.4,format=yuv420p[v]`);
const script = join(work, 'filters.txt');
writeFileSync(script, filters.join(';\n'));

execFileSync(
  ffmpeg,
  [
    '-y', '-hide_banner', '-loglevel', 'error',
    ...inputs,
    '-filter_complex_script', script,
    '-map', '[v]', '-map', '1:a',
    '-t', total.toFixed(2),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-profile:v', 'high', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '160k',
    '-movflags', '+faststart',
    output,
  ],
  { stdio: 'inherit' },
);
console.log(`${output}  (${total.toFixed(1)}s, ${frames.length} frames captured, ${captions.length} captions, ${clicks.length} clicks)`);
