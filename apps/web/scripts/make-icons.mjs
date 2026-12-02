/**
 * Draws the app icons from the mark and saves them as PNG, using the browser
 * that Playwright already installs for the tests. Run it again only when the
 * mark changes: `node scripts/make-icons.mjs`. The PNGs are committed.
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../public/icons', import.meta.url));
mkdirSync(out, { recursive: true });

/**
 * The mark on an ink square: the vermilion disc and the dashed ring, which
 * overlap by a quarter of their width.
 * `inset` shrinks the drawing toward the centre; maskable icons need their
 * content inside the middle 80%, because the system crops the corners.
 */
const svg = (size, { inset = 0, rounded = true } = {}) => {
  const s = size;
  const scale = 1 - inset * 2;
  const unit = (s * scale) / 32;
  const ox = s * inset;
  const oy = s * inset;
  const id = `${size}-${inset}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
    <defs>
      <!-- A dark ground lit softly from the top left. -->
      <radialGradient id="bg-${id}" cx="28%" cy="18%" r="95%">
        <stop offset="0" stop-color="#34322a"/>
        <stop offset="0.55" stop-color="#1b1a14"/>
        <stop offset="1" stop-color="#0c0b08"/>
      </radialGradient>
      <!-- The disc as an object, like the token in the app: lit above, shaded below. -->
      <radialGradient id="disc-${id}" cx="38%" cy="30%" r="75%">
        <stop offset="0" stop-color="#ff7448"/>
        <stop offset="0.55" stop-color="#e14a22"/>
        <stop offset="1" stop-color="#b53410"/>
      </radialGradient>
      <filter id="lift-${id}" x="-50%" y="-50%" width="200%" height="200%">
        <feDropShadow dx="0" dy="${0.5 * unit}" stdDeviation="${0.9 * unit}" flood-color="#000" flood-opacity="0.45"/>
      </filter>
    </defs>
    <rect width="${s}" height="${s}" rx="${rounded ? s * 0.22 : 0}" fill="url(#bg-${id})"/>
    <circle cx="${ox + 11.2 * unit}" cy="${oy + 16 * unit}" r="${7 * unit}" fill="url(#disc-${id})" filter="url(#lift-${id})"/>
    <circle cx="${ox + 21.7 * unit}" cy="${oy + 16 * unit}" r="${6.1 * unit}" fill="none"
      stroke="#f4f1ea" stroke-width="${1.7 * unit}" stroke-linecap="round"
      stroke-dasharray="${2.6 * unit} ${2.72 * unit}"/>
  </svg>`;
};

const icons = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['maskable-512.png', 512, { inset: 0.12, rounded: false }],
  ['apple-touch-icon.png', 180, { rounded: false }],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, options] of icons) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${svg(size, options)}`);
  await page.screenshot({ path: `${out}/${name}`, omitBackground: true });
  console.log(name);
}
await browser.close();
