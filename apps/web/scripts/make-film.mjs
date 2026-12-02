/**
 * Makes the thirty-second film.
 *
 * It is composed, not screen-recorded. Real screenshots of the running app
 * are the material; a small timeline moves them as layers (camera moves in
 * 3D, collages, type in motion, the token's flight) and every one of the 900
 * frames is drawn and photographed in turn, so the result is exact and
 * repeatable instead of depending on how fast the machine was that day.
 *
 * Three things are generated here and none is stock material:
 *   - narration, by a Gemini text-to-speech voice, one clip per scene, each
 *     transcribed back and compared with its line before it is used;
 *   - music and sound, synthesised: twelve bars of a soft pad, a plucked
 *     figure and a bass, written here note by note; whooshes on the cuts; and the
 *     intro's own boom where the mark comes together;
 *   - the picture.
 *
 *   npx rsbuild preview --port 4173          (in another terminal, after a build)
 *   FFMPEG=/path/to/ffmpeg node scripts/make-film.mjs [base URL]
 *
 * Needs GEMINI_API_KEY (read from apps/api/.env if not set) and a full ffmpeg.
 * FRAMES=0,45,90 renders only those frames as stills, to check a scene.
 * REUSE_VOICE=1 keeps narration clips already made.
 * FILM_SCALE=2 makes the 4K version, as gume-film-4k.mp4.
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:4173';
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const work = process.env.VIDEO_WORK ?? join(tmpdir(), 'gume-film');
/** FILM_SCALE=2 draws every frame at twice the size: 3840 x 2160. The layout is the same. */
const SCALE = Number(process.env.FILM_SCALE ?? 1);
const output = fileURLToPath(new URL(`../public/media/gume-film${SCALE === 2 ? '-4k' : ''}.mp4`, import.meta.url));
const frameDir = join(work, 'frames');
mkdirSync(frameDir, { recursive: true });
mkdirSync(fileURLToPath(new URL('../public/media', import.meta.url)), { recursive: true });

const W = 1920;
const H = 1080;
const FPS = 30;
const LENGTH = 30;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const only = process.env.FRAMES?.split(',').map(Number);

/* ── The script: what is said, and when ─────────────────────────────────── */

/**
 * `say` is what the voice reads. The name is spelled the way it sounds,
 * because it is a Portuguese word. `at` is when the line starts and `until`
 * is when it must be over, which is just before the next one starts.
 */
const LINES = [
  { name: 'squeeze', at: 0.35, until: 3.3, say: 'Forty accounts. Two interventions this week.' },
  { name: 'scatter', at: 3.75, until: 6.9, say: 'The facts are scattered. So the loudest account wins.' },
  { name: 'three', at: 7.25, until: 12.3, say: 'Goomeh keeps three questions apart: what it’s worth, how long you have, and what you know.' },
  { name: 'decide', at: 12.7, until: 18.5, say: 'Cove looks healthy. But a critical issue is open. So you commit one.' },
  { name: 'missing', at: 18.95, until: 22.9, say: 'Drift has readings missing. Missing is not zero. Ask first.' },
  { name: 'every', at: 23.2, until: 26.5, say: 'On any screen. Light or dark. Even offline.' },
  { name: 'end', at: 27.45, until: 29.8, say: 'Goomeh. Decide on evidence.' },
];

/**
 * The scenes are written on their own clock. The film opens with 1.8 seconds
 * that belong to no scene, and wins that time back by playing the decision
 * scene (12.35 to 18.75) a little faster. This turns a scene time into a film time.
 */
const OPENING = 1.8;
const FAST = [12.35, 18.75];
const filmTime = (t) =>
  t < FAST[0] ? t + OPENING : t < FAST[1] ? FAST[0] + OPENING + ((t - FAST[0]) * (FAST[1] - FAST[0] - OPENING)) / (FAST[1] - FAST[0]) : t;
for (const line of LINES) Object.assign(line, { at: filmTime(line.at), until: filmTime(line.until) });

/* ── Narration ──────────────────────────────────────────────────────────── */

const apiKey =
  process.env.GEMINI_API_KEY ??
  readFileSync(fileURLToPath(new URL('../../api/.env', import.meta.url)), 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim();

/** Tried in order: when one has no quota left today, the next one reads the line. */
const TTS_MODELS = (process.env.GEMINI_TTS_MODEL ?? 'gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview').split(',');
const CHECK_MODEL = process.env.GEMINI_CHECK_MODEL ?? 'gemini-3.5-flash-lite';
const VOICE = process.env.GEMINI_VOICE ?? 'Charon';
/** No style direction by default: the speech model was found to read one aloud before the line. */
const DIRECTION = process.env.GEMINI_DIRECTION ?? '';

const toWav = (pcm, sampleRate) => {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
};

/** Seconds of sound in a WAV file, read from its header. */
const durationOf = (file) => {
  const bytes = readFileSync(file);
  const byteRate = bytes.readUInt32LE(28);
  const data = bytes.indexOf('data', 12);
  const declared = bytes.readUInt32LE(data + 4);
  const size = declared > 0 && declared <= bytes.length - data - 8 ? declared : bytes.length - data - 8;
  return size / byteRate;
};

const gemini = async (model, body) => {
  // The speech model allows only a few requests a minute: wait and try again.
  for (let attempt = 1; ; attempt += 1) {
    let response;
    try {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (error) {
      if (attempt >= 5) throw error;
      console.log(`  ${model}: ${error.name}; trying again`);
      continue;
    }
    if (response.ok) return response.json();
    const text = await response.text();
    if ((response.status === 429 || response.status >= 500) && attempt < 8) {
      const asked = Number(text.match(/"retryDelay":\s*"(\d+)/)?.[1] ?? 20);
      if (asked > 120) throw new Error(`${model}: quota is used up for now (retry in ${asked}s)`);
      console.log(`  ${model} answered ${response.status}; waiting ${asked + 3}s`);
      await sleep((asked + 3) * 1000);
      continue;
    }
    throw new Error(`${model} failed: ${response.status} ${text.slice(0, 200)}`);
  }
};

/** What is actually said in a clip, so a wrong reading is caught without listening. */
const transcribe = async (file) => {
  const reply = await gemini(CHECK_MODEL, {
    contents: [
      {
        parts: [
          { inlineData: { mimeType: 'audio/wav', data: readFileSync(file).toString('base64') } },
          { text: 'Transcribe exactly what is said in this recording. Reply with the words only.' },
        ],
      },
    ],
  });
  return (reply.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
};

/** The transcriber may write a number as digits: "40" is the same word as "forty". */
const words = (text) => text.toLowerCase().replace(/\b40\b/g, 'forty').replace(/\b2\b/g, 'two').replace(/\b3\b/g, 'three').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);

const speak = async (line) => {
  const file = join(work, `voice-${line.name}.wav`);
  if (existsSync(file) && process.env.REUSE_VOICE) return file;
  let reply;
  for (const [index, model] of TTS_MODELS.entries()) {
    try {
      reply = await gemini(model, {
        contents: [{ parts: [{ text: DIRECTION + line.say }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } },
        },
      });
      break;
    } catch (error) {
      if (index === TTS_MODELS.length - 1) throw error;
      console.log(`  ${error.message.slice(0, 110)}; trying ${TTS_MODELS[index + 1]}`);
    }
  }
  const part = reply.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
  if (!part) throw new Error(`speech for "${line.name}" came back empty`);
  const bytes = Buffer.from(part.inlineData.data, 'base64');
  const rate = Number((part.inlineData.mimeType ?? '').match(/rate=(\d+)/)?.[1] ?? 24000);
  const raw = join(work, `raw-${line.name}.wav`);
  writeFileSync(raw, bytes.subarray(0, 4).toString() === 'RIFF' ? bytes : toWav(bytes, rate));
  // Cut the silence before and after, so a clip is as long as its words.
  const trim = 'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.03';
  execFileSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-i', raw, '-af', `${trim},areverse,${trim},areverse`, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', file]);
  await sleep(9000); // stay under the per-minute limit
  return file;
};

const voice = [];
if (!only) {
  if (!apiKey) throw new Error('Set GEMINI_API_KEY, or put it in apps/api/.env');
  console.log(`narration: ${TTS_MODELS[0]}, voice ${VOICE}`);
  let wrong = 0;
  for (const line of LINES) {
    const file = await speak(line);
    const heard = await transcribe(file);
    // The name may be heard and spelled in several ways; every other word must be there.
    const expected = words(line.say).filter((w) => w !== 'goomeh');
    const got = words(heard);
    const missing = expected.filter((w) => !got.includes(w));
    const extra = got.length - words(line.say).length;
    const sound = missing.length === 0 && extra <= 2;
    const seconds = durationOf(file);
    const room = line.until - line.at;
    // A clip slightly too long for its scene is sped up a little; much too long is an error.
    const tempo = seconds > room ? seconds / room : 1;
    if (!sound || tempo > 1.18) wrong += 1;
    voice.push({ ...line, file, seconds, tempo });
    console.log(
      `  ${line.name.padEnd(8)} ${seconds.toFixed(2)}s of ${room.toFixed(2)}s  ${sound ? 'ok   ' : 'CHECK'}${tempo > 1 ? ` x${tempo.toFixed(2)}` : ''}  heard: "${heard}"`,
    );
  }
  if (wrong > 0 && !process.env.ALLOW_MISREAD) {
    throw new Error(`${wrong} narration clip(s) are wrong or too long. Run again, or set ALLOW_MISREAD=1.`);
  }
}

/* ── Material: screenshots of the app ───────────────────────────────────── */

const browser = await chromium.launch();

const open = async ({ width, height, scale, theme = 'light' }) => {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale * SCALE, colorScheme: theme });
  await context.addInitScript((chosen) => {
    localStorage.setItem('gume/intro', 'seen');
    localStorage.setItem('gume/theme', chosen);
    localStorage.setItem('gume/install-dismissed', String(Date.now()));
  }, theme);
  return { context, page: await context.newPage() };
};
const png = (buffer) => `data:image/png;base64,${buffer.toString('base64')}`;
const shot = async (target) => png(await target.screenshot());
/** Where one element sits inside another, as fractions of the outer one. */
const within = async (inner, outer) => {
  const a = await inner.boundingBox();
  const b = await outer.boundingBox();
  return { x: (a.x - b.x) / b.width, y: (a.y - b.y) / b.height, w: a.width / b.width, h: a.height / b.height };
};

console.log('capturing the app');
const A = {};
const G = {};
{
  const { context, page } = await open({ width: 1440, height: 900, scale: 2 });
  await page.goto(`${base}/accounts/cove`);
  await page.waitForTimeout(700);
  const row = (name) => page.getByRole('link', { name: new RegExp(`^${name} `) });
  A.rows = [];
  for (const name of ['Cove', 'Ember', 'Beacon', 'Drift', 'Atlas', 'Field']) A.rows.push(await shot(row(name)));
  const cove = row('Cove');
  const box = await cove.boundingBox();
  G.rowRatio = box.height / box.width;
  G.acv = await within(cove.locator('[class*="acv"]'), cove);
  G.runway = await within(cove.locator('[class*="time-"]'), cove);
  G.strip = await within(cove.locator('[class*="strip"]'), cove);

  const head = page.locator('article > header');
  A.head = await shot(head);
  G.headRatio = (await head.boundingBox()).height / (await head.boundingBox()).width;
  G.title = await within(head.locator('h1'), head);
  G.status = await within(head.locator('[class*="status-"]').first(), head);

  const signals = page.getByRole('region', { name: 'Signals' });
  A.signals = await shot(signals);
  G.signalsRatio = (await signals.boundingBox()).height / (await signals.boundingBox()).width;
  G.critical = await within(signals.locator('li').nth(1), signals);

  const plan = page.getByRole('region', { name: 'Plan' });
  await plan.getByRole('button', { name: 'Plan this account' }).click();
  await plan.getByRole('radio', { name: /Escalate the support issue/ }).check();
  await plan.getByLabel('Next follow-up date').fill('2026-12-05');
  await page.waitForTimeout(500);
  const sheet = page.getByRole('dialog', { name: 'Plan for Cove' });
  A.sheet = await shot(sheet);
  G.sheetRatio = (await sheet.boundingBox()).height / (await sheet.boundingBox()).width;
  await plan.getByRole('button', { name: 'Save plan' }).click();
  await page.waitForTimeout(4300);
  A.planSaved = await shot(plan);
  G.planRatio = (await plan.boundingBox()).height / (await plan.boundingBox()).width;

  await page.goto(`${base}/accounts/drift`);
  await page.waitForTimeout(600);
  A.drift = await shot(page.getByRole('region', { name: 'Signals' }));
  A.desktop = png(await page.screenshot());
  await context.close();
}
{
  const { context, page } = await open({ width: 1440, height: 900, scale: 1.5, theme: 'dark' });
  await page.goto(`${base}/accounts/cove`);
  await page.waitForTimeout(700);
  A.desktopDark = png(await page.screenshot());
  await context.close();
}
{
  const { context, page } = await open({ width: 1440, height: 900, scale: 1.5 });
  await page.goto(`${base}/accounts/cove`);
  await page.waitForTimeout(700);
  A.desktopLight = png(await page.screenshot());
  await context.close();
}
{
  const { context, page } = await open({ width: 393, height: 798, scale: 2.5, theme: 'dark' });
  await page.goto(`${base}/`);
  await page.waitForTimeout(700);
  A.phoneDark = png(await page.screenshot());
  await context.close();
}
{
  const { context, page } = await open({ width: 1024, height: 768, scale: 1.5 });
  await page.goto(`${base}/accounts/beacon`);
  await page.waitForTimeout(700);
  A.tablet = png(await page.screenshot());
  await context.close();
}
{
  const { context, page } = await open({ width: 393, height: 798, scale: 2.5 });
  await page.goto(`${base}/`);
  await page.waitForTimeout(700);
  A.phone = png(await page.screenshot());
  await context.close();
}

/* ── The film ───────────────────────────────────────────────────────────── */

const INK = '#16150f';
const PAPER = '#f1efe9';
const ACCENT = '#dc4520';

const css = `
  * { box-sizing: border-box; margin: 0; }
  html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: ${PAPER}; }
  body { color: ${INK}; font-family: 'Inter Variable', system-ui, sans-serif; }
  #stage { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; background: ${PAPER}; }
  .scene { position: absolute; inset: 0; overflow: hidden; background: ${PAPER}; display: none; }
  .scene > *, .abs { position: absolute; }
  .display { font-family: 'Bricolage Grotesque Variable', system-ui, sans-serif; font-weight: 800; letter-spacing: -0.045em; line-height: 1; white-space: nowrap; }
  .mono { font-family: 'Geist Mono Variable', ui-monospace, monospace; letter-spacing: 0.04em; }
  .accent { color: ${ACCENT}; }
  .muted { color: #6b695f; }
  img { display: block; }
  .card { border-radius: 26px; box-shadow: 0 2px 6px rgb(22 21 15 / .07), 0 50px 90px -40px rgb(22 21 15 / .45); }
  .dot { position: absolute; width: 46px; height: 46px; border-radius: 50%; background: ${INK}; }
  .disc { position: absolute; border-radius: 50%; background: ${ACCENT}; box-shadow: inset 0 -5px 0 rgb(0 0 0 / .16), 0 6px 14px rgb(176 50 14 / .4); }
  .wave { position: absolute; border-radius: 50%; border: 6px solid ${ACCENT}; }
  /* The ground is never still: two slow lights, a drifting grid, a turning ring. */
  .amb { inset: 0; overflow: hidden; }
  .amb i { position: absolute; display: block; }
  .amb .ga { width: 1400px; height: 1400px; background: radial-gradient(closest-side, rgb(220 69 32 / .15), rgb(220 69 32 / 0)); }
  .amb .gb { width: 1600px; height: 1600px; background: radial-gradient(closest-side, rgb(22 21 15 / .08), rgb(22 21 15 / 0)); }
  .amb .gr { inset: 0; background-image: radial-gradient(rgb(22 21 15 / .13) 2px, transparent 2.6px); background-size: 56px 56px; -webkit-mask-image: radial-gradient(ellipse 75% 75% at 50% 50%, #000 15%, transparent 78%); }
  .amb .or { width: 1200px; height: 1200px; border-radius: 50%; border: 3px dashed rgb(22 21 15 / .09); }
  .unused-pill { display: flex; align-items: center; gap: 14px; padding: 16px 28px 16px 22px; border-radius: 999px; background: ${INK}; color: ${PAPER}; font: 650 34px 'Inter Variable', sans-serif; box-shadow: 0 24px 40px -18px rgb(22 21 15 / .55); }
  .hatch { background: repeating-linear-gradient(135deg, rgb(22 21 15 / .16) 0 3px, transparent 3px 16px); }

  /* A drawn spreadsheet: a depiction, not a screenshot of anyone's product. */
  .sheet3d { width: 520px; height: 340px; padding: 26px; border-radius: 22px; background: #fdfcfa; box-shadow: 0 40px 80px -40px rgb(22 21 15 / .5), 0 0 0 1px rgb(22 21 15 / .06); }
  .sheet3d b { display: block; font: 700 30px 'Inter Variable', sans-serif; letter-spacing: -0.02em; margin-bottom: 18px; }
  .cells { display: grid; grid-template-columns: 1.4fr 1fr 1fr 1fr; gap: 10px 12px; }
  .cells i { height: 22px; border-radius: 6px; background: rgb(22 21 15 / .09); }

  /* Devices, as in the store images. */
  .laptop .lid { position: relative; padding: 20px 20px 24px; border-radius: 28px 28px 8px 8px; background: linear-gradient(160deg, #2e2d27, #0e0d0a); box-shadow: inset 0 0 0 2px #45433b; }
  .laptop .lid img { width: 100%; border-radius: 6px; }
  .both { position: relative; }
  .both > .over { position: absolute; inset: 0; }
  .laptop .base { height: 24px; margin: 0 -84px; border-radius: 5px 5px 24px 24px; background: linear-gradient(#e6e3da, #b3afa3 70%, #8f8b80); box-shadow: 0 50px 70px -30px rgb(22 21 15 / .55); }
  .tablet { padding: 24px; border-radius: 42px; background: linear-gradient(160deg, #2e2d27, #0e0d0a); box-shadow: inset 0 0 0 2px #45433b, 0 60px 90px -40px rgb(22 21 15 / .55); }
  .tablet img { width: 100%; border-radius: 18px; }
  .phone { padding: 12px; border-radius: 62px; background: linear-gradient(150deg, #34332c, #0c0b08); box-shadow: inset 0 0 0 2px #4a4840, 0 60px 90px -40px rgb(22 21 15 / .6); }
  .phone .screen { overflow: hidden; border-radius: 52px; background: ${PAPER}; }
  .phone .bar { height: 42px; }
  .phone img { width: 100%; }
`;

const dots = Array.from({ length: 40 }, (_, i) => `<i class="dot" id="d${i}" style="left:${(i % 8) * 76}px;top:${Math.floor(i / 8) * 76}px"></i>`).join('');
const cells = (seed) =>
  Array.from({ length: 28 }, (_, i) => `<i style="width:${40 + ((i * 37 + seed * 53) % 60)}%${(i + seed) % 9 === 4 ? `;background:${ACCENT}` : ''}"></i>`).join('');
const rowsHtml = A.rows.map((src, i) => `<img id="r${i}" src="${src}" style="width:808px;margin-bottom:16px;border-radius:36px">`).join('');

const markup = `
<style>${css}</style>
<div id="stage">

  <div class="scene" id="s1">
    <div class="amb"><i class="ga"></i><i class="gb"></i><i class="gr"></i><i class="or"></i></div>
    <div class="display" id="s1a" style="left:150px;top:330px;font-size:128px">40 accounts.</div>
    <div class="display" id="s1b" style="left:150px;top:480px;font-size:128px"><span class="accent">2</span> interventions.</div>
    <div class="mono muted" id="s1c" style="left:156px;top:640px;font-size:30px">THIS WEEK</div>
    <div id="s1grid" style="left:1220px;top:340px;width:600px;height:380px">${dots}</div>
    <div id="s1wipe" style="border-radius:50%;background:${ACCENT}"></div>
  </div>

  <div class="scene" id="s2" style="perspective:1700px">
    <div class="amb"><i class="ga"></i><i class="gb"></i><i class="gr"></i><i class="or"></i></div>
    <div class="sheet3d" id="c0"><b>Renewals</b><div class="cells">${cells(1)}</div></div>
    <div class="sheet3d" id="c1"><b>Usage</b><div class="cells">${cells(2)}</div></div>
    <div class="sheet3d" id="c2"><b>Support notes</b><div class="cells">${cells(3)}</div></div>
    <div class="display" id="s2a" style="left:150px;top:770px;font-size:112px">Three spreadsheets.</div>
    <div class="display accent" id="s2b" style="left:150px;top:890px;font-size:112px">One guess.</div>
  </div>

  <div class="scene" id="s3">
    <div class="amb"><i class="ga"></i><i class="gb"></i><i class="gr"></i><i class="or"></i></div>
    <div id="q" style="left:0;top:0;width:808px;transform-origin:0 0">${rowsHtml}</div>
    <div id="hl" style="border-radius:22px;border:6px solid ${ACCENT};box-shadow:0 0 0 9999px rgb(241 239 233 / .0)"></div>
    <div class="display" id="s3t" style="left:150px;top:96px;font-size:92px">Three questions, kept apart.</div>
    <div class="display" id="l0" style="left:0;top:820px;width:${W}px;text-align:center;font-size:120px"><span class="mono muted" style="font-size:34px;vertical-align:middle;margin-right:26px">01</span>What it’s worth.</div>
    <div class="display" id="l1" style="left:0;top:820px;width:${W}px;text-align:center;font-size:120px"><span class="mono muted" style="font-size:34px;vertical-align:middle;margin-right:26px">02</span>How long you have.</div>
    <div class="display" id="l2" style="left:0;top:820px;width:${W}px;text-align:center;font-size:120px"><span class="mono muted" style="font-size:34px;vertical-align:middle;margin-right:26px">03</span>What you know.</div>
  </div>

  <div class="scene" id="s4">
    <div class="amb"><i class="ga"></i><i class="gb"></i><i class="gr"></i><i class="or"></i></div>
    <img class="card" id="s4head" src="${A.head}" style="left:110px;top:60px;width:1240px">
    <div class="card" id="s4sigbox" style="left:110px;top:0;width:410px;overflow:hidden;background:#fdfcfa">
      <img id="s4sig" src="${A.signals}" style="width:410px">
    </div>
    <div id="s4ring" style="border-radius:18px;border:6px solid ${ACCENT}"></div>
    <div class="display" id="s4a" style="left:580px;top:0;font-size:84px">Looks healthy.</div>
    <div class="display accent" id="s4b" style="left:580px;top:0;font-size:84px">One critical issue.</div>
    <div class="display" id="s4c" style="left:580px;top:0;font-size:86px">So you commit <span class="accent">one.</span></div>
    <div class="mono muted" id="s4d" style="left:586px;top:0;font-size:28px">AN OWNER · A DATE · THE EVIDENCE</div>
    <img class="card" id="s4sheet" src="${A.sheet}" style="left:1400px;top:0;width:430px">
    <img class="card" id="s4plan" src="${A.planSaved}" style="left:1400px;top:0;width:430px">
    <div id="s4tray" style="left:1400px;top:-120px;width:430px;height:84px;border-radius:999px;background:${INK}">
      <span style="position:absolute;left:36px;top:25px;font:650 27px 'Inter Variable',sans-serif;color:rgb(241 239 233 / .66)">This week</span>
    </div>
    <div class="disc" id="s4t0" style="width:52px;height:52px"></div>
    <div class="disc" id="s4t1" style="width:52px;height:52px"></div>
    <div class="wave" id="s4w0"></div>
    <div class="wave" id="s4w1" style="border-color:${INK};border-width:4px"></div>
  </div>

  <div class="scene" id="s5">
    <div class="amb"><i class="ga"></i><i class="gb"></i><i class="gr"></i><i class="or"></i></div>
    <img class="card" id="s5sig" src="${A.drift}" style="left:150px;top:0;width:520px">
    <div class="display" id="s5a" style="left:790px;top:250px;font-size:176px">Missing</div>
    <div class="display" id="s5b" style="left:790px;top:440px;font-size:176px">is <span class="accent">not</span> zero.</div>
    <div id="s5ring" style="left:796px;top:716px;width:76px;height:76px;border-radius:50%;border:8px dashed ${INK}"></div>
    <div class="display" id="s5c" style="left:906px;top:706px;font-size:96px">Ask first.</div>
    <div class="hatch" id="s5hatch" style="inset:0;background-color:${PAPER}"></div>
  </div>

  <div class="scene" id="s6" style="perspective:2200px;background:transparent">
    <div class="amb"><i class="ga"></i><i class="gb"></i><i class="gr"></i><i class="or"></i></div>
    <div class="display" id="s6a" style="left:150px;top:92px;font-size:84px">Any screen.</div>
    <div class="display" id="s6b" style="left:650px;top:92px;font-size:84px">Light or dark.</div>
    <div class="display accent" id="s6c" style="left:1200px;top:92px;font-size:84px">Even offline.</div>
    <div id="s6world" style="left:0;top:0;width:${W}px;height:${H}px;transform-style:preserve-3d">
      <div class="tablet abs" id="s6tab" style="left:90px;top:440px;width:700px"><img src="${A.tablet}"></div>
      <div class="laptop abs" id="s6lap" style="left:470px;top:300px;width:1000px"><div class="lid"><div class="both"><img src="${A.desktopLight}"><img class="over" id="s6dark" src="${A.desktopDark}"></div></div><div class="base"></div></div>
      <div class="phone abs" id="s6pho" style="left:1420px;top:290px;width:330px"><div class="screen"><div class="both"><div class="bar"></div><img src="${A.phone}"><div class="over" id="s6phoDark" style="background:#201f1c"><div class="bar"></div><img src="${A.phoneDark}"></div></div></div></div>
    </div>
  </div>

  <div class="scene" id="s7">
    <div class="amb"><i class="ga"></i><i class="gb"></i><i class="gr"></i><i class="or"></i></div>
    <div class="wave" id="s7w0"></div>
    <div class="wave" id="s7w1" style="border-color:${INK};border-width:4px"></div>
    <div id="s7lock" style="left:0;top:0;width:${W}px;height:${H}px">
      <div class="abs" id="s7disc" style="width:190px;height:190px;border-radius:50%;background:${ACCENT}"></div>
      <svg class="abs" id="s7ring" width="190" height="190" viewBox="0 0 190 190"><circle cx="95" cy="95" r="86" fill="none" stroke="${INK}" stroke-width="17" stroke-dasharray="36 28" stroke-linecap="butt"/></svg>
      <div class="display abs" id="s7name" style="top:372px;font-size:300px">gume</div>
    </div>
    <div class="abs" id="s7tag" style="left:0;top:760px;width:${W}px;text-align:center;font:500 56px 'Inter Variable',sans-serif;color:#55534a">Decide on evidence.</div>
  </div>

  <div class="wave abs" id="s0w0" style="border-color:${INK};border-width:3px"></div>
  <div class="wave abs" id="s0w1" style="border-color:${INK};border-width:3px"></div>
  <div class="wave abs" id="s0w2" style="border-color:${INK};border-width:3px"></div>
  <svg class="abs" id="s0clock" width="300" height="300" viewBox="0 0 300 300" style="left:810px;top:335px;overflow:visible">
    <g stroke="${INK}" stroke-width="15" stroke-linecap="round"><path d="M98 250 82 278"/><path d="M202 250 218 278"/></g>
    <g id="s0bellL"><path d="M48 74a40 40 0 0 1 80 0z" fill="${ACCENT}" transform="rotate(-34 88 74)"/></g>
    <g id="s0bellR"><path d="M172 74a40 40 0 0 1 80 0z" fill="${ACCENT}" transform="rotate(34 212 74)"/></g>
    <g id="s0hammer"><path d="M150 66V40" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><circle cx="150" cy="36" r="11" fill="${INK}"/></g>
    <circle cx="150" cy="165" r="100" fill="${INK}"/>
    <circle cx="150" cy="165" r="80" fill="#fdfcfa"/>
    <g stroke="${INK}" stroke-width="6" stroke-linecap="round" opacity=".35"><path d="M150 95v12"/><path d="M150 223v12"/><path d="M80 165h12"/><path d="M208 165h12"/></g>
    <g stroke="${INK}" stroke-linecap="round"><path d="M150 165V104" stroke-width="9"/><path d="M150 165v44" stroke-width="12"/></g>
    <circle cx="150" cy="165" r="9" fill="${ACCENT}"/>
  </svg>
  <div class="mono muted abs" id="s0cap" style="left:0;top:730px;width:${W}px;text-align:center;font-size:32px">MONDAY · 6:00 AM</div>
  <i class="dot" id="s0dot" style="left:0;top:0"></i>

</div>`;

/** Runs in the page: defines window.renderFilm(seconds). */
const defineFilm = (G) => {
  const W = 1920;
  const H = 1080;
  const el = (id) => document.getElementById(id);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const mix = (a, b, k) => a + (b - a) * k;
  const out = (x) => 1 - (1 - x) ** 3;
  const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  const back = (x) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2;
  const lin = (x) => x;
  /** How far along the stretch from a to b the film is, eased, 0 to 1. */
  const p = (t, a, b, ease = out) => ease(clamp((t - a) / (b - a)));
  const set = (id, style) => Object.assign(el(id).style, style);
  const show = (id, on) => (el(id).style.display = on ? 'block' : 'none');
  /** Fade and rise in between a and b; gone again by c..d if given. */
  const rise = (id, t, a, b, c, d, dy = 50) => {
    const k = p(t, a, b);
    const gone = c === undefined ? 0 : p(t, c, d, inOut);
    set(id, { opacity: k * (1 - gone), transform: `translateY(${mix(dy, 0, k) - gone * 30}px)` });
  };

  const scenes = {
    /* 1 ─ Forty accounts, two interventions. */
    s1: [0, 3.9, (t) => {
      rise('s1a', t, 0.1, 0.65);
      rise('s1b', t, 1.75, 2.3);
      rise('s1c', t, 2.1, 2.6, undefined, undefined, 20);
      const chosen = [11, 28];
      for (let i = 0; i < 40; i += 1) {
        const pop = p(t, 0.45 + i * 0.024, 0.85 + i * 0.024, back);
        const pick = chosen.includes(i);
        const lift = p(t, 1.7, 2.35, back);
        el(`d${i}`).style.transform = `scale(${pop * (pick ? mix(1, 1.85, lift) : mix(1, 0.7, p(t, 1.7, 2.3)))})`;
        el(`d${i}`).style.background = pick && t > 1.7 ? '#dc4520' : '#16150f';
        el(`d${i}`).style.opacity = pick ? 1 : mix(1, 0.16, p(t, 1.7, 2.3));
      }
      // One of the two tokens grows until it is the whole screen: the cut.
      const grow = p(t, 2.85, 3.4, inOut);
      const size = mix(0, 4600, grow);
      set('s1wipe', { left: `${1220 + 3 * 76 + 23 - size / 2}px`, top: `${340 + 76 + 23 - size / 2}px`, width: `${size}px`, height: `${size}px` });
    }],

    /* 2 ─ Three spreadsheets, one guess. */
    s2: [3.3, 7.3, (t) => {
      // Revealed through a hole that opens in the vermilion.
      el('s2').style.clipPath = `circle(${mix(0, 1250, p(t, 3.3, 3.95))}px at 50% 46%)`;
      const home = [
        { x: 250, y: 150, ry: 26, rx: 8, rz: -7, z: 0, from: -900 },
        { x: 700, y: 90, ry: -4, rx: 10, rz: 3, z: 140, from: 0 },
        { x: 1150, y: 190, ry: -28, rx: 6, rz: 8, z: -40, from: 900 },
      ];
      const gather = p(t, 5.95, 6.8, inOut);
      home.forEach((c, i) => {
        const enter = p(t, 3.5 + i * 0.13, 4.4 + i * 0.13);
        const drift = Math.sin(t * 1.3 + i * 2.1) * 10;
        const x = mix(mix(c.x + c.from, c.x, enter), 700, gather);
        const y = mix(mix(c.y + 500, c.y, enter) + drift, 180, gather);
        set(`c${i}`, {
          left: `${x}px`, top: `${y}px`, opacity: enter * (1 - p(t, 6.5, 6.85)),
          transform: `translateZ(${mix(c.z, 0, gather)}px) rotateY(${mix(c.ry, 0, gather) + drift * 0.15}deg) rotateX(${mix(c.rx, 0, gather)}deg) rotateZ(${mix(c.rz, 0, gather)}deg) scale(${mix(1, 0.42, gather)})`,
        });
      });
      rise('s2a', t, 4.05, 4.55, 6.2, 6.7);
      rise('s2b', t, 5.0, 5.4, 6.3, 6.8);
    }],

    /* 3 ─ Three questions, kept apart: a flight over the queue, then into one row. */
    s3: [6.75, 12.6, (t) => {
      set('s3', { opacity: p(t, 6.75, 7.15) });
      const rowH = 808 * G.rowRatio;
      // The camera comes in low over the rows, then levels out on the first one.
      const fly = p(t, 6.9, 8.7, inOut);
      const focus = p(t, 8.5, 9.3, inOut);
      const scale = mix(mix(1.1, 1.0, fly), 1.9, focus);
      const x = mix(mix(520, 556, fly), (W - 808 * 1.9) / 2, focus);
      const y = mix(mix(900, 120, fly), 330, focus);
      const tilt = mix(mix(52, 22, fly), 0, focus);
      const turn = mix(mix(-12, -5, fly), 0, focus);
      set('q', { transform: `translate(${x}px, ${y}px) perspective(1500px) rotateX(${tilt}deg) rotateZ(${turn}deg) scale(${scale})` });
      for (let i = 0; i < 6; i += 1) {
        el(`r${i}`).style.opacity = p(t, 6.95 + i * 0.12, 7.4 + i * 0.12) * (i === 0 ? 1 : mix(1, 0, focus));
      }
      rise('s3t', t, 8.9, 9.4, 12.0, 12.4, 30);

      // The frame moves from one part of the row to the next.
      const parts = [G.acv, G.runway, G.strip];
      const at = [9.25, 10.25, 11.25];
      const box = (g) => ({ x: x + g.x * 808 * 1.9 - 14, y: y + g.y * rowH * 1.9 - 12, w: g.w * 808 * 1.9 + 28, h: g.h * rowH * 1.9 + 24 });
      let b = box(parts[0]);
      for (let i = 1; i < 3; i += 1) {
        const k = p(t, at[i] - 0.05, at[i] + 0.4, inOut);
        const n = box(parts[i]);
        b = { x: mix(b.x, n.x, k), y: mix(b.y, n.y, k), w: mix(b.w, n.w, k), h: mix(b.h, n.h, k) };
      }
      const frame = p(t, 9.2, 9.6, back) * (1 - p(t, 12.05, 12.35));
      set('hl', { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, opacity: clamp(frame), transform: `scale(${mix(1.25, 1, clamp(frame))})` });
      for (let i = 0; i < 3; i += 1) {
        const end = i === 2 ? 12.05 : at[i + 1] - 0.05;
        rise(`l${i}`, t, at[i], at[i] + 0.35, end, end + 0.28, 60);
      }
      // Out: the camera pushes through the row.
      const push = p(t, 12.15, 12.6, inOut);
      el('q').style.opacity = 1 - push;
      el('q').style.filter = `blur(${push * 14}px)`;
      if (push > 0) el('q').style.transform += ` scale(${1 + push * 0.6})`;
    }],

    /* 4 ─ Decide: healthy, but one critical issue; so a token is committed. */
    s4: [12.35, 18.75, (t) => {
      set('s4', { opacity: p(t, 12.35, 12.75) * (1 - p(t, 18.45, 18.75, inOut)) });
      const headW = 1240;
      const headH = headW * G.headRatio;
      const sigW = 410;
      const sigH = sigW * G.signalsRatio;
      const sigY = 60 + headH + 34;
      const boxH = H - sigY - 56;
      // The whole composition drifts slowly: the camera is never quite still.
      const drift = mix(-10, 10, p(t, 12.4, 18.7, lin));

      set('s4head', { opacity: p(t, 12.45, 12.95), transform: `translate(${drift}px, ${mix(-140, 0, p(t, 12.45, 13.05))}px)` });
      set('s4sigbox', {
        top: `${sigY}px`, height: `${boxH}px`, opacity: p(t, 12.7, 13.2),
        transform: `translate(${drift * 0.6}px, ${mix(220, 0, p(t, 12.7, 13.35))}px)`,
      });
      const ring = p(t, 13.75, 14.15, back) * (1 - p(t, 15.6, 15.95));
      set('s4ring', {
        left: `${110 + drift * 0.6 + G.critical.x * sigW + 6}px`, top: `${sigY + G.critical.y * sigH - 2}px`,
        width: `${G.critical.w * sigW - 12}px`, height: `${Math.min(G.critical.h * sigH + 4, boxH - G.critical.y * sigH - 6)}px`,
        opacity: clamp(ring), transform: `scale(${mix(1.15, 1, clamp(ring))})`,
      });
      set('s4a', { top: `${sigY + 70}px` });
      set('s4b', { top: `${sigY + 170}px` });
      set('s4c', { top: `${sigY + 90}px` });
      set('s4d', { top: `${sigY + 212}px` });
      rise('s4a', t, 13.0, 13.45, 15.6, 15.95);
      rise('s4b', t, 13.75, 14.2, 15.6, 15.95);

      // The tray drops in on the right; the plan sheet rises under it like a drawer.
      const tray = clamp(p(t, 14.1, 14.6, back));
      const trayY = mix(-120, 60, tray);
      set('s4tray', { top: `${trayY}px`, transform: `translateX(${drift * 0.8}px)` });
      const colY = 60 + 84 + 30;
      const sheetH = 430 * G.sheetRatio;
      const up = p(t, 14.4, 15.1) * (1 - p(t, 15.7, 16.15, inOut));
      set('s4sheet', { top: `${mix(H + 40, colY, up)}px`, opacity: up > 0.02 ? 1 : 0, transform: `translateX(${drift * 0.8}px)` });
      const saved = clamp(p(t, 16.4, 16.95, back));
      set('s4plan', { top: `${colY}px`, opacity: saved, transform: `translateX(${drift * 0.8}px) scale(${mix(0.88, 1, saved)})`, transformOrigin: '50% 0' });
      void sheetH;

      // One token stays in the tray. The other is thrown to the account, and lands.
      const trayX = 1400 + drift * 0.8;
      set('s4t0', { left: `${trayX + 262}px`, top: `${trayY + 16}px`, opacity: tray });
      const flight = p(t, 15.95, 16.65, inOut);
      const target = {
        x: 110 + drift + (G.status.x + G.status.w) * headW + 24,
        y: 60 + (G.status.y + G.status.h / 2) * headH - 26,
      };
      const from = { x: trayX + 332, y: trayY + 16 };
      const tx = mix(from.x, target.x, flight);
      const ty = mix(from.y, target.y, flight) - Math.sin(flight * Math.PI) * 150;
      set('s4t1', { left: `${tx}px`, top: `${ty}px`, opacity: tray, transform: `scale(${1 + Math.sin(flight * Math.PI) * 0.55})` });
      [['s4w0', 0], ['s4w1', 0.12]].forEach(([id, lag]) => {
        const k = p(t, 16.65 + lag, 17.5 + lag);
        const size = mix(40, 440, k);
        set(id, { left: `${target.x + 26 - size / 2}px`, top: `${target.y + 26 - size / 2}px`, width: `${size}px`, height: `${size}px`, opacity: k > 0 && k < 1 ? 1 - k : 0 });
      });
      rise('s4c', t, 16.55, 17.0, 18.2, 18.5);
      rise('s4d', t, 17.0, 17.4, 18.2, 18.5, 20);
    }],

    /* 5 ─ Missing is not zero. */
    s5: [18.45, 23.2, (t) => {
      // A band of hatching sweeps across: the mark for "we do not know".
      const inK = p(t, 18.45, 19.05, inOut);
      const outK = p(t, 19.05, 19.7, inOut);
      el('s5hatch').style.clipPath = `inset(0 ${(1 - inK) * 100}% 0 ${outK * 100}%)`;
      const sigH = 520 * G.signalsRatio;
      const float = Math.sin(t * 1.1) * 8;
      set('s5sig', {
        top: `${(H - sigH) / 2}px`, opacity: p(t, 19.05, 19.5),
        transform: `perspective(1600px) rotateY(${mix(22, 9, p(t, 19.0, 22.9, lin))}deg) translateY(${float}px) scale(${mix(0.92, 1, p(t, 19.05, 19.8))})`,
      });
      rise('s5a', t, 19.75, 20.2);
      rise('s5b', t, 20.35, 20.8);
      rise('s5c', t, 21.4, 21.85);
      const k = p(t, 21.3, 21.75, back);
      set('s5ring', { opacity: clamp(k), transform: `scale(${clamp(k)}) rotate(${t * 140}deg)` });
      // Out: the camera travels right, so this scene leaves to the left as the next arrives.
      const leave = p(t, 22.7, 23.2, inOut);
      el('s5').style.opacity = 1 - leave;
      return `translateX(${-leave * 620}px)`;
    }],

    /* 6 ─ Any screen, light or dark, even offline: three devices in space. */
    s6: [22.75, 26.9, (t) => {
      set('s6', { opacity: p(t, 22.75, 23.15) * (1 - p(t, 26.45, 26.85, inOut)) });
      const arrive = p(t, 22.75, 23.6);
      const pan = p(t, 22.8, 26.8, lin);
      set('s6world', { transform: `translateX(${mix(760, 0, arrive)}px) rotateY(${mix(-30, -17, arrive) + mix(0, 28, pan)}deg) rotateX(${mix(7, 3, pan)}deg) scale(0.93)` });
      const enter = (a) => clamp(p(t, a, a + 0.7, back));
      set('s6lap', { transform: `translateZ(-140px) scale(${mix(0.86, 1, enter(22.85))})`, opacity: p(t, 22.85, 23.2) });
      set('s6tab', { transform: `translateZ(-420px) rotateY(16deg) translateX(${mix(-160, 0, p(t, 22.95, 23.8))}px) scale(${mix(0.86, 1, enter(22.95))})`, opacity: p(t, 22.95, 23.3) });
      set('s6pho', { transform: `translateZ(190px) rotateY(-12deg) translateX(${mix(220, 0, p(t, 23.05, 23.9))}px) scale(${mix(0.86, 1, enter(23.05))})`, opacity: p(t, 23.05, 23.4) });
      // "Light or dark": the dark theme is drawn across the screens, one after the other.
      const dark = (a) => `inset(0 ${(1 - p(t, a, a + 0.6, inOut)) * 100}% 0 0)`;
      el('s6dark').style.clipPath = dark(24.2);
      el('s6phoDark').style.clipPath = dark(24.4);
      rise('s6a', t, 23.25, 23.65, undefined, undefined, 30);
      rise('s6b', t, 24.2, 24.6, undefined, undefined, 30);
      rise('s6c', t, 25.25, 25.65, undefined, undefined, 30);
      return `translateX(${mix(120, 0, arrive)}px)`;
    }],

    /* 7 ─ The mark: what is open meets what is decided. */
    s7: [26.6, 30.01, (t) => {
      set('s7', { opacity: p(t, 26.6, 26.9) });
      const meet = p(t, 26.75, 27.4, (x) => x * x * x);
      // Final lockup: disc, ring overlapping it by a quarter, then the name.
      const slide = p(t, 27.6, 28.3, inOut);
      const size = 190;
      const step = size * 0.75;
      const nameW = el('s7name').offsetWidth;
      const lockW = size + step + 70 + nameW;
      const discX = mix((W - (size + step)) / 2, (W - lockW) / 2, slide);
      const y = 445;
      const settle = 1 + Math.sin(clamp((t - 27.4) / 0.5) * Math.PI) * 0.12;
      set('s7disc', { left: `${mix(-260, discX, meet)}px`, top: `${y}px`, transform: `scale(${t > 27.4 ? settle : 1})` });
      set('s7ring', { left: `${mix(W + 80, discX + step, meet)}px`, top: `${y}px`, transform: `rotate(${mix(-220, 0, p(t, 26.75, 27.9))}deg)` });
      set('s7name', { left: `${discX + size + step + 70}px`, opacity: slide, clipPath: `inset(0 ${(1 - slide) * 100}% 0 0)` });
      [['s7w0', 0], ['s7w1', 0.14]].forEach(([id, lag]) => {
        const k = p(t, 27.4 + lag, 28.5 + lag);
        const d = mix(120, 1500, k);
        set(id, { left: `${W / 2 - d / 2}px`, top: `${y + size / 2 - d / 2}px`, width: `${d}px`, height: `${d}px`, opacity: k > 0 && k < 1 ? (1 - k) * 0.9 : 0 });
      });
      rise('s7tag', t, 28.45, 28.95, undefined, undefined, 24);
    }],
  };

  /** The opening and the faster decision scene: film time to scene time. */
  const OPENING = 1.8;
  const FAST = [12.35, 18.75];
  const sceneTime = (T) =>
    T < OPENING ? 0 : T < FAST[0] + OPENING ? T - OPENING : T < FAST[1] ? FAST[0] + ((T - FAST[0] - OPENING) * (FAST[1] - FAST[0])) / (FAST[1] - FAST[0] - OPENING) : T;

  /** The ground behind every scene, always moving a little. */
  const grounds = [...document.querySelectorAll('.amb')];
  const ground = (T) => {
    for (const g of grounds) {
      const [ga, gb, gr, or] = g.children;
      ga.style.transform = `translate(${260 + Math.sin(T * 0.23) * 560}px, ${-160 + Math.cos(T * 0.19) * 300}px)`;
      gb.style.transform = `translate(${160 + Math.cos(T * 0.17 + 2) * 640}px, ${-260 + Math.sin(T * 0.21 + 1) * 320}px)`;
      gr.style.backgroundPosition = `${-T * 11}px ${T * 6}px`;
      or.style.transform = `translate(${1150 + Math.sin(T * 0.13) * 120}px, ${330 + Math.cos(T * 0.11) * 90}px) rotate(${T * 5}deg)`;
    }
  };

  /**
   * The opening: an alarm clock goes off, early on Monday. A hand stops it,
   * and the clock becomes the first of the forty accounts.
   */
  const opening = (T, t) => {
    const cx = W / 2;
    const cy = 500;
    const home = { x: 1220 + 3 * 76, y: 340 + 76 };
    const RING = [0.2, 1.2];
    const TAP = 1.26;
    const ringing = T > RING[0] && T < RING[1] ? Math.min(1, (T - RING[0]) / 0.12) : 0;
    const shake = Math.sin(T * Math.PI * 2 * 13) * ringing;
    const arrive = clamp(p(T, 0.02, 0.3, back));
    const tap = Math.sin(clamp((T - TAP) / 0.16) * Math.PI);
    const go = p(T, 1.42, 2.05, inOut);
    const melt = p(T, 1.42, 1.62);
    set('s0clock', {
      display: melt < 1 ? 'block' : 'none',
      opacity: 1 - melt,
      transformOrigin: '150px 165px',
      transform: `translateY(${tap * 14}px) rotate(${shake * 6}deg) scale(${arrive * mix(1.5, 0.45, melt)}, ${arrive * mix(1.5, 0.45, melt) * (1 - tap * 0.1)})`,
    });
    el('s0hammer').setAttribute('transform', `rotate(${shake * 24} 150 70)`);
    el('s0bellL').setAttribute('transform', `translate(${-ringing * 3 + shake * 3} ${-Math.abs(shake) * 4})`);
    el('s0bellR').setAttribute('transform', `translate(${ringing * 3 + shake * 3} ${-Math.abs(shake) * 4})`);
    // The sound leaving the bells, drawn.
    [['s0w0', 0.22], ['s0w1', 0.54], ['s0w2', 0.86]].forEach(([id, at]) => {
      const k = p(T, at, at + 0.7);
      const d = mix(380, 980, k);
      set(id, { left: `${cx - d / 2}px`, top: `${cy - 40 - d / 2}px`, width: `${d}px`, height: `${d}px`, opacity: k > 0 && k < 1 ? (1 - k) * 0.4 : 0 });
    });
    set('s0cap', { opacity: p(T, 0.1, 0.4) * (1 - p(T, 1.35, 1.6, inOut)) });
    // The clock's body shrinks into one dot, which takes its place in the grid.
    set('s0dot', {
      display: melt > 0 && t < 1.13 ? 'block' : 'none',
      opacity: melt,
      transform: `translate(${mix(cx - 23, home.x, go)}px, ${mix(cy - 23, home.y, go) - Math.sin(go * Math.PI) * 90}px) scale(${mix(300 / 46, 1, p(T, 1.42, 1.9, inOut))})`,
    });
  };

  window.renderFilm = (T) => {
    const t = sceneTime(T);
    ground(T);
    opening(T, t);
    for (const [id, [from, to, draw]] of Object.entries(scenes)) {
      const on = t >= from && t < to;
      show(id, on);
      if (!on) continue;
      const extra = draw(t) ?? '';
      // A slow push in on every scene after the first: the camera is always travelling.
      const push = id === 's1' ? 1 : 1 + 0.035 * clamp((t - from) / (to - from));
      el(id).style.transform = `${extra} scale(${push})`;
    }
  };
};

/** Runs in the page: the music, the cuts and the boom, as 16-bit samples in base64. */
const renderSound = async ({ length, cuts, ticks, land, meet, musicLevel, alarm }) => {
  const rate = 48000;
  const ctx = new OfflineAudioContext(1, rate * length, rate);
  const master = ctx.createGain();
  master.gain.value = 0.9;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.ratio.value = 10;
  master.connect(limiter).connect(ctx.destination);

  const noise = ctx.createBuffer(1, rate * 3, rate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const exp = 'exponentialRampToValueAtTime';

  // The music: twelve bars at 96 beats a minute, which is thirty seconds exactly.
  // A soft pad holds each chord, a plucked figure moves over it, a bass sits under it.
  // The last bar is the home chord, and it starts where the mark comes together.
  {
    const beat = 60 / 96;
    const bar = beat * 4;
    const hz = (note) => 440 * 2 ** ((note - 69) / 12);
    const music = ctx.createGain();
    music.gain.value = musicLevel;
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
    const BARS = ['D', 'D', 'Bm', 'G', 'D', 'A', 'Bm', 'G', 'Df', 'G', 'A', 'D'];

    const tone = (type, freq, at, stop, shape, detune = 0) => {
      const osc = Object.assign(ctx.createOscillator(), { type });
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const gain = ctx.createGain();
      shape(gain.gain);
      osc.connect(gain).connect(music);
      osc.start(at);
      osc.stop(Math.min(length, stop));
    };
    const pluck = (note, at, level) => {
      [[1, 1], [2, 0.22]].forEach(([mult, part]) =>
        tone('sine', hz(note) * mult, at, at + 1.5, (g) => {
          g.setValueAtTime(0.0001, at);
          g[exp](level * part, at + 0.008);
          g[exp](0.0001, at + 1.4);
        }),
      );
    };

    BARS.forEach((name, index) => {
      const chord = CHORDS[name];
      const at = index * bar;
      const last = index === BARS.length - 1;
      const end = last ? length - 0.5 : at + bar;
      // Pad: two slightly detuned voices a note, slow in, overlapping the next chord.
      chord.pad.forEach((note) =>
        [-6, 6].forEach((detune) =>
          tone('triangle', hz(note), at, end + 1.3, (g) => {
            g.setValueAtTime(0.0001, at);
            g[exp](0.024, at + 0.7);
            g.setValueAtTime(0.024, end);
            g[exp](0.0001, end + 1.2);
          }, detune),
        ),
      );
      // Bass: the root on the first beat, and again, softer, before the third.
      [[0, 0.11], [beat * 2.5, 0.06]].forEach(([offset, level]) => {
        if (last && offset > 0) return;
        ['sine', 'triangle'].forEach((type, octave) =>
          tone(type, hz(chord.bass + 12 * octave), at + offset, at + offset + bar, (g) => {
            g.setValueAtTime(0.0001, at + offset);
            g[exp](level * (octave ? 0.25 : 1), at + offset + 0.03);
            g[exp](0.0001, at + offset + bar * 0.95);
          }),
        );
      });
      // The plucked figure. The first bar only hints at it; the last one is a single rolled chord.
      if (last) {
        [62, 66, 69, 74, 78].forEach((note, i) => pluck(note, at + 0.05 + i * 0.09, 0.085));
      } else if (index === 0) {
        pluck(chord.arp[2], at + beat * 2, 0.04);
        pluck(chord.arp[3], at + beat * 3, 0.05);
      } else {
        const order = [0, 1, 2, 3, 2, 1, 2, 1];
        const touch = [1, 0.5, 0.7, 0.9, 0.6, 0.5, 0.7, 0.45];
        order.forEach((step, i) => pluck(chord.arp[step], at + (i * beat) / 2, 0.062 * touch[i]));
      }
    });
  }

  // A whoosh on each cut: filtered noise rising and falling.
  cuts.forEach((at) => {
    const src = Object.assign(ctx.createBufferSource(), { buffer: noise });
    const filter = Object.assign(ctx.createBiquadFilter(), { type: 'bandpass' });
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(260, at - 0.3);
    filter.frequency[exp](2600, at);
    filter.frequency[exp](320, at + 0.35);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at - 0.3);
    gain.gain[exp](0.075, at);
    gain.gain[exp](0.0001, at + 0.4);
    src.connect(filter).connect(gain).connect(master);
    src.start(Math.max(0, at - 0.3));
    src.stop(at + 0.45);
  });

  // A soft knock: for each of the three questions, and louder where the token lands.
  const knock = (at, level, from = 120, to = 46) => {
    const osc = Object.assign(ctx.createOscillator(), { type: 'sine' });
    osc.frequency.setValueAtTime(from, at);
    osc.frequency[exp](to, at + 0.22);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain[exp](level, at + 0.008);
    gain.gain[exp](0.0001, at + 0.42);
    osc.connect(gain).connect(master);
    osc.start(at);
    osc.stop(at + 0.45);
  };
  ticks.forEach((at) => knock(at, 0.16, 240, 120));
  knock(land, 0.5);
  // The opening's alarm clock: a hammer between two bells, twenty-six strikes a second,
  // each a short ring of three partials that are not in tune, as a bell's are. Then the hand.
  for (let at = alarm.from, hit = 0; at < alarm.to; at += 1 / 26, hit += 1) {
    [[2380, 1], [3590, 0.6], [5230, 0.3]].forEach(([freq, part]) => {
      const osc = Object.assign(ctx.createOscillator(), { type: 'sine' });
      osc.frequency.value = freq * (hit % 2 ? 1.018 : 1);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain[exp](alarm.level * part, at + 0.003);
      gain.gain[exp](0.0001, at + 0.09);
      osc.connect(gain).connect(master);
      osc.start(at);
      osc.stop(at + 0.1);
    });
  }
  knock(alarm.to + 0.06, 0.42, 150, 58);

  // The boom, from the same recipe the app's intro plays, where the mark meets.
  {
    const t0 = meet - 0.5;
    const src = () => Object.assign(ctx.createBufferSource(), { buffer: noise });
    const env = (points) => {
      const gain = ctx.createGain();
      points.forEach(([kind, value, time], i) => (i === 0 ? gain.gain.setValueAtTime(value, time) : gain.gain[kind](value, time)));
      return gain;
    };
    const riser = src();
    const rf = Object.assign(ctx.createBiquadFilter(), { type: 'bandpass' });
    rf.Q.value = 1.2;
    rf.frequency.setValueAtTime(180, t0);
    rf.frequency[exp](3200, meet);
    riser.connect(rf).connect(env([['', 0.0001, t0], [exp, 0.2, meet - 0.02], ['linearRampToValueAtTime', 0, meet + 0.02]])).connect(master);
    riser.start(t0); riser.stop(meet + 0.05);
    const sub = Object.assign(ctx.createOscillator(), { type: 'sine' });
    sub.frequency.setValueAtTime(150, meet);
    sub.frequency[exp](34, meet + 0.55);
    sub.connect(env([['', 0.0001, meet], [exp, 0.9, meet + 0.012], [exp, 0.0001, meet + 1.5]])).connect(master);
    sub.start(meet); sub.stop(meet + 1.6);
    const body = Object.assign(ctx.createOscillator(), { type: 'triangle' });
    body.frequency.setValueAtTime(110, meet);
    body.frequency[exp](52, meet + 0.4);
    body.connect(env([['', 0.0001, meet], [exp, 0.4, meet + 0.01], [exp, 0.0001, meet + 0.7]])).connect(master);
    body.start(meet); body.stop(meet + 0.8);
    const crack = src();
    const cf = Object.assign(ctx.createBiquadFilter(), { type: 'lowpass' });
    cf.frequency.setValueAtTime(7000, meet);
    cf.frequency[exp](260, meet + 0.45);
    crack.connect(cf).connect(env([['', 0.55, meet], [exp, 0.0001, meet + 0.5]])).connect(master);
    crack.start(meet); crack.stop(meet + 0.55);
  }

  const rendered = (await ctx.startRendering()).getChannelData(0);
  const bytes = new Uint8Array(rendered.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < rendered.length; i += 1) view.setInt16(i * 2, Math.max(-1, Math.min(1, rendered[i])) * 32767, true);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

console.log('composing');
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
await context.addInitScript(() => localStorage.setItem('gume/intro', 'seen'));
const page = await context.newPage();
// Composed on a page of the app itself, so its own fonts are already loaded.
await page.goto(`${base}/`);
await page.evaluate((html) => {
  document.body.innerHTML = html;
}, markup);
await page.evaluate(defineFilm, G);
await page.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
  // Draw each scene once so every font it uses is loaded before frame one.
  for (let t = 0; t < 30; t += 1.5) window.renderFilm(t);
  await document.fonts.ready;
});

if (only) {
  for (const frame of only) {
    await page.evaluate((t) => window.renderFilm(t), frame / FPS);
    const file = join(work, `still-${String(frame).padStart(4, '0')}.png`);
    await page.screenshot({ path: file });
    console.log(file);
  }
  await browser.close();
  process.exit(0);
}

console.log(`drawing ${LENGTH * FPS} frames`);
rmSync(frameDir, { recursive: true, force: true });
mkdirSync(frameDir, { recursive: true });
for (let frame = 0; frame < LENGTH * FPS; frame += 1) {
  await page.evaluate((t) => window.renderFilm(t), frame / FPS);
  await page.screenshot({ path: join(frameDir, `f${String(frame).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 95 });
  if (frame % 150 === 0) console.log(`  ${frame}`);
}

const soundFile = join(work, 'sound.wav');
writeFileSync(
  soundFile,
  toWav(
    Buffer.from(
      await page.evaluate(renderSound, {
        length: LENGTH,
        cuts: [OPENING, ...[3.3, 6.9, 12.4, 18.75, 22.95, 26.65].map(filmTime)],
        ticks: [9.3, 10.3, 11.3].map(filmTime),
        land: filmTime(16.65),
        meet: 27.4,
        musicLevel: Number(process.env.MUSIC ?? 1),
        alarm: { from: 0.2, to: 1.2, level: Number(process.env.ALARM ?? 0.05) },
      }),
      'base64',
    ),
    48000,
  ),
);
await browser.close();

/* ── Putting it together ────────────────────────────────────────────────── */

const inputs = ['-framerate', String(FPS), '-i', join(frameDir, 'f%04d.jpg'), '-i', soundFile];
const filters = ['[1:a]volume=0.85[bed]'];
const mixed = ['[bed]'];
voice.forEach((clip, index) => {
  inputs.push('-i', clip.file);
  const tempo = clip.tempo > 1 ? `atempo=${clip.tempo.toFixed(3)},` : '';
  filters.push(`[${index + 2}:a]${tempo}adelay=${Math.round(clip.at * 1000)}:all=1,volume=1.5[v${index}]`);
  mixed.push(`[v${index}]`);
});
filters.push(`${mixed.join('')}amix=inputs=${mixed.length}:normalize=0:duration=longest,alimiter=limit=0.95,afade=t=out:st=${LENGTH - 0.5}:d=0.5[a]`);
filters.push(`[0:v]fade=t=in:st=0:d=0.2,fade=t=out:st=${LENGTH - 0.3}:d=0.3:color=0xf1efe9,format=yuv420p[v]`);

execFileSync(
  ffmpeg,
  [
    '-y', '-hide_banner', '-loglevel', 'error',
    ...inputs,
    '-filter_complex', filters.join(';'),
    '-map', '[v]', '-map', '[a]',
    '-t', String(LENGTH),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-profile:v', 'high', '-level', SCALE === 2 ? '5.1' : '4.1', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '192k',
    '-movflags', '+faststart',
    output,
  ],
  { stdio: 'inherit' },
);
console.log(`\n${output}  (${LENGTH}s)`);
