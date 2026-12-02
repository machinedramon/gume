/**
 * Makes the presentation images a browser shows when the app is installed,
 * the way a store listing shows screenshots: five for wide screens (desktop
 * and tablet) and five for phones.
 *
 * Each image is a real screenshot of the running app, fitted exactly into a
 * drawn device (a laptop, a tablet or a phone) and set on a designed frame
 * with a headline. Nothing is mocked up: if the app changes, running this
 * again shows the app as it is.
 *
 *   npx rsbuild preview --port 4173      (in another terminal, after a build)
 *   node scripts/make-store-shots.mjs [base URL]
 *
 * The web manifest knows two kinds of screen, "wide" and "narrow", and all
 * images of one kind must share an aspect ratio. So the tablet appears as a
 * device inside a wide frame.
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:4173';
const out = fileURLToPath(new URL('../public/store', import.meta.url));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();

/* ── Screenshots of the app itself ──────────────────────────────────────── */

/** A visitor who has seen the intro and declined the install card. */
const open = async ({ width, height, scale, theme = 'light' }) => {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme: theme,
  });
  await context.addInitScript((chosen) => {
    localStorage.setItem('gume/intro', 'seen');
    localStorage.setItem('gume/theme', chosen);
    localStorage.setItem('gume/install-dismissed', String(Date.now()));
  }, theme);
  return { context, page: await context.newPage() };
};

const shot = async (page) => `data:image/png;base64,${(await page.screenshot()).toString('base64')}`;

const openPlanSheet = (page) => page.getByRole('button', { name: 'Plan this account' }).click();

const savePlan = async (page, intervention, date) => {
  await openPlanSheet(page);
  await page.getByRole('radio', { name: intervention }).check();
  await page.getByLabel('Next follow-up date').fill(date);
  await page.getByRole('button', { name: 'Save plan' }).click();
  await page.waitForTimeout(4200); // the moment and the confirmation have passed
};

const DESKTOP = { width: 1440, height: 900, scale: 2 };
const TABLET = { width: 1024, height: 768, scale: 2 };
/** An iPhone 15 screen, less the status bar that the drawn phone supplies. */
const PHONE = { width: 393, height: 798, scale: 3 };

const captures = {};

{
  const { context, page } = await open(DESKTOP);
  await page.goto(`${base}/accounts/cove`);
  await page.waitForTimeout(600);
  captures.desktopOverview = await shot(page);
  await page.goto(`${base}/accounts/beacon`);
  await openPlanSheet(page);
  await page.waitForTimeout(700);
  captures.desktopSheet = await shot(page);
  await page.keyboard.press('Escape');
  await page.goto(`${base}/accounts/cove`);
  await savePlan(page, /Escalate the support issue/, '2026-12-05');
  captures.desktopPlan = await shot(page);
  await context.close();
}
{
  const { context, page } = await open({ ...DESKTOP, theme: 'dark' });
  await page.goto(`${base}/accounts/cove`);
  await savePlan(page, /Escalate the support issue/, '2026-12-05');
  captures.desktopDark = await shot(page);
  await context.close();
}
{
  const { context, page } = await open(TABLET);
  await page.goto(`${base}/accounts/drift`);
  await page.waitForTimeout(600);
  captures.tablet = await shot(page);
  await context.close();
}
{
  const { context, page } = await open(PHONE);
  await page.goto(`${base}/`);
  await page.waitForTimeout(600);
  captures.phoneQueue = await shot(page);
  await page.goto(`${base}/accounts/drift`);
  await page.waitForTimeout(600);
  captures.phoneDrift = await shot(page);
  await page.goto(`${base}/accounts/cove`);
  await page.getByRole('tab', { name: 'Plan' }).click();
  await openPlanSheet(page);
  await page.waitForTimeout(900);
  captures.phoneSheet = await shot(page);
  await page.keyboard.press('Escape');
  await page.goto(`${base}/`);
  await page.getByRole('button', { name: /This week/ }).click();
  await page.waitForTimeout(900);
  captures.phoneWeek = await shot(page);
  await context.close();
}
{
  const { context, page } = await open({ ...PHONE, theme: 'dark' });
  await page.goto(`${base}/accounts/cove`);
  await page.getByRole('tab', { name: 'Plan' }).click();
  await savePlan(page, /Escalate the support issue/, '2026-12-05');
  captures.phoneDark = await shot(page);
  await context.close();
}

/* ── The frames ─────────────────────────────────────────────────────────── */

const INK = '#16150f';
const PAPER = '#f1efe9';
const ACCENT = '#dc4520';

const mark = (width) => `
  <svg width="${width}" viewBox="0 0 30 18" aria-hidden="true">
    <circle cx="9" cy="9" r="8" fill="${ACCENT}"/>
    <circle cx="21" cy="9" r="7.25" fill="none" stroke="${INK}" stroke-width="1.5" stroke-dasharray="3 2.4"/>
  </svg>`;

/** The mark's two shapes, very large, as the ground the device stands on. */
const backdrop = ({ width, height, cx, cy, r }) => `
  <svg class="backdrop" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${ACCENT}"/>
    <circle cx="${cx + r * 1.5}" cy="${cy}" r="${r * 0.94}" fill="none" stroke="${INK}"
      stroke-width="${r * 0.022}" stroke-linecap="round" stroke-dasharray="${r * 0.2} ${r * 0.17}" opacity="0.9"/>
  </svg>`;

const css = `
  * { box-sizing: border-box; margin: 0; }
  body { background: ${PAPER}; color: ${INK}; font-family: 'Inter Variable', system-ui, sans-serif; overflow: hidden; }
  .frame { position: relative; overflow: hidden; background: ${PAPER}; }
  .backdrop { position: absolute; inset: 0; }
  .display { font-family: 'Bricolage Grotesque Variable', system-ui, sans-serif; font-weight: 800; letter-spacing: -0.045em; line-height: 0.98; }
  .brand { display: flex; align-items: center; gap: 0.32em; }
  .step { font-family: 'Geist Mono Variable', ui-monospace, monospace; letter-spacing: 0.04em; color: #6b695f; }
  .sub { color: #55534a; line-height: 1.32; }
  .accent { color: ${ACCENT}; }
  .copy, .device { position: absolute; }
  img { display: block; width: 100%; }

  /* ── A laptop: a dark lid around the screen, and the edge of its base. */
  .laptop .lid {
    position: relative; padding: 26px 26px 30px; border-radius: 34px 34px 10px 10px;
    background: linear-gradient(160deg, #2e2d27, #0e0d0a);
    box-shadow: inset 0 0 0 2px #45433b, 0 70px 120px -50px rgb(22 21 15 / .55);
  }
  .laptop .lid::before { content: ''; position: absolute; left: 50%; top: 10px; width: 8px; height: 8px; margin-left: -4px; border-radius: 50%; background: #3d3b34; }
  .laptop .lid img { border-radius: 8px; }
  .laptop .base {
    position: relative; height: 30px; margin: 0 -110px; border-radius: 6px 6px 30px 30px;
    background: linear-gradient(#e6e3da, #b3afa3 70%, #8f8b80);
    box-shadow: 0 40px 60px -30px rgb(22 21 15 / .5);
  }
  .laptop .base::before { content: ''; position: absolute; left: 50%; top: 0; width: 260px; height: 12px; margin-left: -130px; border-radius: 0 0 12px 12px; background: #9c988c; }

  /* ── A tablet: an even bezel all round. */
  .tablet {
    position: relative; padding: 38px; border-radius: 62px;
    background: linear-gradient(160deg, #2e2d27, #0e0d0a);
    box-shadow: inset 0 0 0 2px #45433b, 0 70px 120px -50px rgb(22 21 15 / .55);
  }
  .tablet::before { content: ''; position: absolute; left: 50%; top: 15px; width: 9px; height: 9px; margin-left: -4.5px; border-radius: 50%; background: #3d3b34; }
  .tablet img { border-radius: 26px; }

  /* ── A phone: body, side buttons, a screen with a status bar and the island. */
  .phone {
    position: relative; padding: 18px; border-radius: 104px;
    background: linear-gradient(150deg, #34332c, #0c0b08);
    box-shadow: inset 0 0 0 3px #4a4840, inset 0 0 0 7px #0c0b08, 0 80px 130px -50px rgb(22 21 15 / .6);
  }
  .phone::before, .phone::after { content: ''; position: absolute; width: 7px; border-radius: 4px; background: #2a2923; }
  .phone::before { left: -6px; top: 250px; height: 130px; box-shadow: 0 170px 0 #2a2923; }
  .phone::after { right: -6px; top: 330px; height: 190px; }
  .phone .screen { position: relative; overflow: hidden; border-radius: 88px; }
  .phone .status { position: relative; display: flex; align-items: center; justify-content: space-between; font-weight: 650; }
  .phone .island { position: absolute; left: 50%; border-radius: 999px; background: #050505; }
  .phone .signs { display: flex; align-items: center; }
  .phone .bars { display: flex; align-items: flex-end; }
  .phone .bars i { display: block; border-radius: 2px; background: currentColor; }
  .phone .battery { border: 2px solid currentColor; border-radius: 7px; opacity: .9; padding: 2px; }
  .phone .battery i { display: block; height: 100%; width: 78%; border-radius: 3px; background: currentColor; }
`;

const laptop = (image) => `<div class="laptop"><div class="lid"><img src="${image}"></div><div class="base"></div></div>`;
const tablet = (image) => `<div class="tablet"><img src="${image}"></div>`;

/** `width` is the phone's outer width; everything inside scales with it. */
const phone = (image, width, { dark = false, dimmed = false } = {}) => {
  const screen = width - 36;
  const unit = screen / 393; // one point of an iPhone 15 screen
  // Behind an open drawer the app is dimmed, and so is the status bar above it.
  const ground = dark ? '#201f1c' : dimmed ? '#a6a49d' : PAPER;
  const ink = dark ? '#f0eee8' : INK;
  return `
    <div class="phone" style="width:${width}px">
      <div class="screen" style="background:${ground};color:${ink}">
        <div class="status" style="height:${54 * unit}px;padding:${6 * unit}px ${30 * unit}px 0;font-size:${16 * unit}px">
          <span>9:41</span>
          <span class="island" style="top:${11 * unit}px;width:${122 * unit}px;height:${35 * unit}px;margin-left:${-61 * unit}px"></span>
          <span class="signs" style="gap:${6 * unit}px">
            <span class="bars" style="gap:${2 * unit}px;height:${11 * unit}px">
              ${[4, 6, 8, 11].map((h) => `<i style="width:${3 * unit}px;height:${h * unit}px"></i>`).join('')}
            </span>
            <span class="battery" style="width:${25 * unit}px;height:${12 * unit}px"><i></i></span>
          </span>
        </div>
        <img src="${image}">
      </div>
    </div>`;
};

const WIDE = { width: 2560, height: 1600 };
const NARROW = { width: 1080, height: 1920 };

const wide = ({ step, headline, sub, device, deviceWidth, left = 980, top }) => `
  <style>${css}
    .frame { width: ${WIDE.width}px; height: ${WIDE.height}px; }
    .copy { left: 130px; top: 110px; width: 780px; }
    .brand { font-size: 46px; }
    .step { font-size: 26px; margin-top: 190px; }
    h1 { font-size: 104px; margin-top: 26px; }
    .sub { font-size: 40px; margin-top: 40px; width: 700px; }
    .device { left: ${left}px; top: ${top}px; width: ${deviceWidth}px; }
  </style>
  <div class="frame">
    ${backdrop({ ...WIDE, cx: 2060, cy: 1500, r: 560 })}
    <div class="copy">
      <div class="brand display">${mark(90)} gume</div>
      <p class="step">${step} / 5</p>
      <h1 class="display">${headline}</h1>
      <p class="sub">${sub}</p>
    </div>
    <div class="device">${device}</div>
  </div>`;

const narrow = ({ step, headline, sub, image, dark, dimmed }) => `
  <style>${css}
    .frame { width: ${NARROW.width}px; height: ${NARROW.height}px; }
    .copy { left: 84px; right: 84px; top: 92px; }
    .brand { font-size: 40px; }
    .step { font-size: 24px; margin-top: 58px; }
    h1 { font-size: 96px; margin-top: 18px; }
    .sub { font-size: 36px; margin-top: 26px; }
    .device { left: 262px; top: 668px; }
  </style>
  <div class="frame">
    ${backdrop({ ...NARROW, cx: 210, cy: 1640, r: 430 })}
    <div class="copy">
      <div class="brand display">${mark(80)} gume</div>
      <p class="step">${step} / 5</p>
      <h1 class="display">${headline}</h1>
      <p class="sub">${sub}</p>
    </div>
    <div class="device">${phone(image, 556, { dark, dimmed })}</div>
  </div>`;

const onLaptop = (image) => ({ device: laptop(image), deviceWidth: 1330, left: 1090, top: 330 });
const onTablet = (image) => ({ device: tablet(image), deviceWidth: 1300, left: 1090, top: 270 });

const frames = [
  ['wide-1.png', WIDE, wide({
    step: 1,
    headline: 'Where do this week’s <span class="accent">interventions</span> go?',
    sub: 'Forty accounts, a few interventions. The queue and one account, on one screen.',
    ...onLaptop(captures.desktopOverview),
  })],
  ['wide-2.png', WIDE, wide({
    step: 2,
    headline: 'Observed. Interpreted. <span class="accent">Agreed.</span>',
    sub: 'What you know, what you only suspect and what you decided never blur into one score.',
    ...onLaptop(captures.desktopPlan),
  })],
  ['wide-3.png', WIDE, wide({
    step: 3,
    headline: 'The action that <span class="accent">fits</span> the problem.',
    sub: 'A bug, falling usage and a silent sponsor each call for something different.',
    ...onLaptop(captures.desktopSheet),
  })],
  ['wide-4.png', WIDE, wide({
    step: 4,
    headline: 'Missing is <span class="accent">not</span> zero.',
    sub: 'On a tablet too: an unknown reading is shown as unknown, never as a bad one.',
    ...onTablet(captures.tablet),
  })],
  ['wide-5.png', WIDE, wide({
    step: 5,
    headline: 'Light or dark. Online or <span class="accent">off.</span>',
    sub: 'Install it and it opens in its own window, with or without a connection.',
    ...onLaptop(captures.desktopDark),
  })],
  ['narrow-1.png', NARROW, narrow({
    step: 1,
    headline: 'Every account, at a <span class="accent">glance.</span>',
    sub: 'Its readings, and the time left before renewal.',
    image: captures.phoneQueue,
  })],
  ['narrow-2.png', NARROW, narrow({
    step: 2,
    headline: 'Missing is <span class="accent">not</span> zero.',
    sub: 'An unknown reading is shown as unknown.',
    image: captures.phoneDrift,
  })],
  ['narrow-3.png', NARROW, narrow({
    step: 3,
    headline: 'Decide, or <span class="accent">find out</span> first.',
    sub: 'Commit an intervention, or record what you need to know.',
    image: captures.phoneSheet,
    dimmed: true,
  })],
  ['narrow-4.png', NARROW, narrow({
    step: 4,
    headline: 'A few to spend. <span class="accent">You</span> say how many.',
    sub: 'This week’s interventions, and where each one went.',
    image: captures.phoneWeek,
    dimmed: true,
  })],
  ['narrow-5.png', NARROW, narrow({
    step: 5,
    headline: 'Light or dark. Online or <span class="accent">off.</span>',
    sub: 'Install it and it opens like any app.',
    image: captures.phoneDark,
    dark: true,
  })],
];

// Composed on a page of the app itself, so its own fonts are already loaded.
const context = await browser.newContext({ deviceScaleFactor: 1 });
await context.addInitScript(() => localStorage.setItem('gume/intro', 'seen'));
const page = await context.newPage();
for (const [name, size, html] of frames) {
  await page.setViewportSize(size);
  await page.goto(`${base}/`);
  await page.evaluate((markup) => {
    document.body.innerHTML = markup;
  }, html);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${name}`, clip: { x: 0, y: 0, ...size } });
  console.log(name);
}
await browser.close();
