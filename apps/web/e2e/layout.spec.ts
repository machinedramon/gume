import { expect, test, type Page } from '@playwright/test';

/**
 * Nothing may break at any size.
 *
 * This file sweeps the app across widths from a small phone to a large
 * desktop, at a short and a tall height, and at each size audits every screen
 * for the ways a layout breaks: the page scrolling, things overlapping,
 * text cut off inside a control, and content sticking out of its card.
 */

const WIDTHS = [320, 360, 393, 430, 540, 600, 720, 768, 820, 912, 960, 961, 1024, 1100, 1180, 1240, 1241, 1280, 1281, 1366, 1440, 1600, 1920];
const HEIGHTS = [640, 900];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('gume/intro', 'seen');
    localStorage.setItem('gume/install-dismissed', String(Date.now()));
  });
});

/** Runs in the page. Returns one line per problem found; empty means sound. */
const audit = (): string[] => {
  const problems: string[] = [];
  const visible = (el: Element): boolean => {
    const box = el.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  };
  const name = (el: Element): string => {
    const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 28);
    return `<${el.tagName.toLowerCase()}> "${text}"`;
  };

  // 1. The page itself never scrolls, in either direction.
  const root = document.documentElement;
  if (root.scrollWidth > window.innerWidth) problems.push(`page is ${root.scrollWidth - window.innerWidth}px too wide`);
  if (root.scrollHeight > window.innerHeight) problems.push(`page is ${root.scrollHeight - window.innerHeight}px too tall`);

  // 2. Siblings laid out in a row never overlap one another.
  const rows = [
    '#root header',
    'nav[aria-label="Views"]',
    'article > header > div > div:first-child',
    'article > header dl',
    'article > header',
    'article > header > div',
    '[role="tablist"]',
    '[role="search"] > div',
    '[role="group"][aria-label="Attention status"]',
    'aside li > a > span:last-child > span:first-child',
    'aside li > a > span:last-child > span:nth-child(2)',
  ];
  for (const selector of rows) {
    for (const parent of document.querySelectorAll(selector)) {
      if (!visible(parent)) continue;
      const kids = [...parent.children].filter(visible);
      for (let i = 0; i < kids.length; i += 1) {
        for (let j = i + 1; j < kids.length; j += 1) {
          const a = kids[i]!.getBoundingClientRect();
          const b = kids[j]!.getBoundingClientRect();
          const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (x > 1.5 && y > 1.5) problems.push(`overlap in ${selector}: ${name(kids[i]!)} and ${name(kids[j]!)}`);
        }
      }
    }
  }

  // 3. No control has its text cut off, unless it is meant to end in "…".
  for (const el of document.querySelectorAll('button, a, [class*="status-"], [class*="badge-"], dt, dd, h1, h2, h3, strong')) {
    if (!visible(el)) continue;
    const style = getComputedStyle(el);
    const clips = style.overflowX !== 'visible';
    if (el.scrollWidth > el.clientWidth + 1 && clips && style.textOverflow !== 'ellipsis' && el.clientWidth > 0) {
      problems.push(`text cut off: ${name(el)}`);
    }
  }

  // 4. Nothing sticks out of its card sideways.
  for (const card of document.querySelectorAll('article > header, article section, aside li > a, #root header > button')) {
    if (!visible(card)) continue;
    const box = card.getBoundingClientRect();
    for (const el of card.querySelectorAll('*')) {
      if (!visible(el) || el.closest('dialog') || el.closest('[class*="burst"]') || el.classList.contains('sr-only')) continue;
      if (getComputedStyle(el).position === 'absolute') continue;
      const inner = el.getBoundingClientRect();
      if (inner.left < box.left - 1.5 || inner.right > box.right + 1.5) {
        problems.push(`sticks out of its card: ${name(el)}`);
        break;
      }
    }
  }

  return [...new Set(problems)];
};

const check = async (page: Page, where: string, found: string[]) => {
  for (const problem of await page.evaluate(audit)) found.push(`${where}: ${problem}`);
};

for (const height of HEIGHTS) {
  for (const width of WIDTHS) {
    test(`nothing breaks at ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const found: string[] = [];

      await page.goto('/');
      await check(page, 'queue', found);

      // An account with the most to show: three risk signals and a long reason.
      await page.goto('/accounts/beacon');
      await check(page, 'account', found);
      const tabs = page.getByRole('tablist');
      if (await tabs.isVisible()) {
        for (const tab of ['Hypotheses', 'Plan', 'Signals']) {
          await tabs.getByRole('tab', { name: tab }).click();
          await check(page, `account, ${tab} tab`, found);
        }
      }

      // The same account once it carries a plan, the tallest state of the plan panel.
      if (await tabs.isVisible()) await tabs.getByRole('tab', { name: 'Plan' }).click();
      await page.getByRole('button', { name: 'Plan this account' }).click();
      await check(page, 'plan sheet', found);
      await page.getByRole('radio', { name: /Re-establish the sponsor relationship/ }).check();
      await page.getByLabel('Next follow-up date').fill('2026-12-06');
      await page.getByRole('button', { name: 'Save plan' }).click();
      await expect(page.getByRole('dialog', { name: /Plan for Beacon/ })).toBeHidden();
      await check(page, 'account with a plan', found);

      await page.goto('/owner');
      await check(page, 'owner view', found);

      expect(found, found.join('\n')).toEqual([]);
    });
  }
}
