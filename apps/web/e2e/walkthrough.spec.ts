import { expect, test, type Page } from '@playwright/test';

/**
 * The reviewer walkthrough from the README, automated. Each test starts from
 * empty browser storage, so it sees the six seeded accounts.
 */

test.beforeEach(async ({ page }) => {
  // The intro has its own tests; everywhere else it is already seen.
  await page.addInitScript(() => localStorage.setItem('gume/intro', 'seen'));
});

const row = (page: Page, name: string) => page.getByRole('link', { name: new RegExp(`^${name} `) });
const signals = (page: Page) => page.getByRole('region', { name: 'Signals' });
const plan = (page: Page) => page.getByRole('region', { name: 'Plan' });
/** The plan form lives in a sheet opened from the plan panel. */
const openPlanSheet = (page: Page) =>
  plan(page).getByRole('button', { name: /Plan this account|Edit plan/ }).click();

test('the queue separates value, evidence and missing information', async ({ page }) => {
  await page.goto('/');

  const actNow = page.getByRole('region', { name: 'Act now' });
  await expect(actNow.getByRole('link')).toHaveCount(3);
  // Atlas is the largest contract and is not asked for attention.
  await expect(page.getByRole('region', { name: 'On track' }).getByRole('link', { name: /^Atlas / })).toBeVisible();
  // Drift has missing readings: it is neither at risk nor healthy.
  await expect(row(page, 'Drift')).toContainText('Needs information');
  await expect(row(page, 'Drift')).toContainText('Adoption Unknown');
  // The suggestion follows evidence first, then value.
  await expect(row(page, 'Cove')).toContainText('Suggested:');
  await expect(row(page, 'Ember')).toContainText('Suggested:');
  await expect(row(page, 'Beacon')).toContainText('Not suggested:');
});

test('compare Cove and Drift, record both plans, and find them after a reload', async ({ page }) => {
  await page.goto('/');

  // Cove: conflicting signals stay visible side by side.
  await row(page, 'Cove').click();
  await expect(page.getByRole('heading', { name: 'Cove', level: 1 })).toBeVisible();
  await expect(signals(page)).toContainText('80%');
  await expect(signals(page)).toContainText('Risk signal: A critical support issue is open');

  // An incomplete plan is refused, field by field.
  await openPlanSheet(page);
  await plan(page).getByRole('button', { name: 'Save plan' }).click();
  await expect(plan(page)).toContainText('Choose an intervention');
  await expect(plan(page)).toContainText('Set the next follow-up date');

  // An intervention that does not fit the problem warns but does not block.
  await plan(page).getByRole('radio', { name: /Run an adoption recovery session/ }).check();
  await expect(plan(page)).toContainText('Check the fit');
  await plan(page).getByRole('radio', { name: /Escalate the support issue/ }).check();
  await expect(plan(page)).not.toContainText('Check the fit');

  // A follow-up after the renewal is refused.
  await plan(page).getByLabel('Next follow-up date').fill('2027-01-15');
  await plan(page).getByRole('button', { name: 'Save plan' }).click();
  await expect(plan(page)).toContainText('must be on or before the renewal date');

  await plan(page).getByLabel('Next follow-up date').fill('2026-12-05');
  await plan(page).getByRole('button', { name: 'Save plan' }).click();
  await expect(plan(page)).toContainText('Plan saved');
  await expect(plan(page)).toContainText('A critical support issue is open · still observed');
  await expect(page.getByText('1 of 2 interventions committed')).toBeVisible();

  // Drift: nothing observed to act on, so record what is missing instead.
  await row(page, 'Drift').click();
  await expect(signals(page)).toContainText('This is not the same as 0% usage');
  await openPlanSheet(page);
  await expect(plan(page).getByRole('radio', { name: 'More information needed' })).toBeChecked();
  await plan(page).getByLabel('What needs to be found out?').fill('Get the last four weeks of usage from the data team.');
  await plan(page).getByLabel('Next follow-up date').fill('2026-12-04');
  await plan(page).getByRole('button', { name: 'Save plan' }).click();
  await expect(plan(page)).toContainText('no slot used');
  await expect(page.getByText('1 of 2 interventions committed')).toBeVisible();

  // Both plans survive a reload.
  await page.reload();
  await expect(plan(page)).toContainText('Get the last four weeks of usage');
  await row(page, 'Cove').click();
  await expect(plan(page)).toContainText('Escalate the support issue');
  await expect(plan(page)).toContainText('Dec 5, 2026');
});

test('resolving the issue changes the status and flags the plan', async ({ page }) => {
  await page.goto('/accounts/cove');
  await openPlanSheet(page);
  await plan(page).getByRole('radio', { name: /Escalate the support issue/ }).check();
  await plan(page).getByLabel('Next follow-up date').fill('2026-12-05');
  await plan(page).getByRole('button', { name: 'Save plan' }).click();

  await signals(page).getByRole('button', { name: 'Mark resolved' }).click();

  await expect(page.getByRole('heading', { name: /Why this account is in “On track”/ })).toBeVisible();
  await expect(plan(page)).toContainText('This plan may no longer be needed');
  await page.getByRole('button', { name: /History/ }).click();
  await expect(page.getByRole('dialog', { name: 'Cove history' })).toContainText(
    'Support updated: Open critical issue → Resolved critical issue',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'On track' }).getByRole('link', { name: /^Cove / })).toBeVisible();
});

test('a recovered reading can move an account into act now', async ({ page }) => {
  await page.goto('/accounts/drift');
  await signals(page).getByRole('button', { name: 'Update adoption' }).click();
  const editor = page.getByRole('form', { name: 'Update adoption' });
  await editor.getByLabel('Adoption reading').selectOption('known');

  await editor.getByLabel('Weekly active licensed users (%)').fill('140');
  await editor.getByRole('button', { name: 'Save reading' }).click();
  await expect(editor).toContainText('Adoption must be a number from 0 to 100');

  await editor.getByLabel('Weekly active licensed users (%)').fill('25');
  await editor.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByRole('heading', { name: /Why this account is in “Act now”/ })).toBeVisible();
});

test('the third intervention is refused, naming the limit', async ({ page }) => {
  for (const [id, option, date] of [
    ['cove', /Escalate the support issue/, '2026-12-05'],
    ['ember', /Support the budget approval/, '2026-12-04'],
  ] as const) {
    await page.goto(`/accounts/${id}`);
    await openPlanSheet(page);
    await plan(page).getByRole('radio', { name: option }).check();
    await plan(page).getByLabel('Next follow-up date').fill(date);
    await plan(page).getByRole('button', { name: 'Save plan' }).click();
    await expect(plan(page)).toContainText('Plan saved');
  }
  await expect(page.getByText('2 of 2 interventions committed')).toBeVisible();

  await page.goto('/accounts/beacon');
  await expect(plan(page)).toContainText('Both interventions for this week are committed');
  await openPlanSheet(page);
  await expect(plan(page)).toContainText('No intervention left this week');
  await plan(page).getByRole('radio', { name: /Re-establish the sponsor relationship/ }).check();
  await plan(page).getByLabel('Next follow-up date').fill('2026-12-06');
  await plan(page).getByRole('button', { name: 'Save plan' }).click();
  await expect(plan(page)).not.toContainText('Plan saved');
  await expect(page.getByText('2 of 2 interventions committed')).toBeVisible();
});

test('the account owner view records follow-through on a saved plan', async ({ page }) => {
  await page.goto('/accounts/cove');
  await openPlanSheet(page);
  await plan(page).getByRole('radio', { name: /Escalate the support issue/ }).check();
  await plan(page).getByLabel('Next follow-up date').fill('2026-12-05');
  await plan(page).getByRole('button', { name: 'Save plan' }).click();

  await page.getByRole('link', { name: /Account owner/ }).click();
  await expect(page.getByText('This view is a simulation')).toBeVisible();
  await page.getByLabel('What happened').fill('Engineering committed to a fix by Friday.');
  await page.getByRole('button', { name: 'Mark as followed through' }).click();

  await page.goto('/accounts/cove');
  await expect(plan(page)).toContainText('Followed through');
  await expect(plan(page)).toContainText('Engineering committed to a fix by Friday.');
});

test('a search with no match shows an empty state that can be cleared', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Search accounts by name or owner').fill('zzz');
  await expect(page.getByText('No accounts match')).toBeVisible();
  await expect(page).toHaveURL(/q=zzz/);
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(page.getByRole('region', { name: 'Act now' }).getByRole('link')).toHaveCount(3);
});

test('the core flow works with the keyboard alone', async ({ page }) => {
  await page.goto('/');
  await row(page, 'Cove').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Cove', level: 1 })).toBeFocused();

  await plan(page).getByRole('button', { name: 'Plan this account' }).focus();
  await page.keyboard.press('Enter');
  await plan(page).getByRole('radio', { name: /Escalate the support issue/ }).focus();
  await page.keyboard.press('Space');
  await plan(page).getByLabel('Next follow-up date').fill('2026-12-05');
  await page.keyboard.press('Enter');
  await expect(plan(page)).toContainText('Plan saved');
});

test('unreadable saved data is replaced by the sample, and the app says so', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('renewal-workbench/state', '{"schemaVersion":0}'));
  await page.goto('/');
  await expect(page.getByText('Saved data could not be read')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Act now' }).getByRole('link')).toHaveCount(3);
});

test('on a narrow screen the queue and the account are separate pages', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(row(page, 'Cove')).toBeVisible();

  await row(page, 'Cove').click();
  await expect(page.getByRole('heading', { name: 'Cove', level: 1 })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Account queue' })).toBeHidden();
  // Nothing is wider than the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole('link', { name: 'All accounts' }).click();
  await expect(row(page, 'Cove')).toBeVisible();
});

test('the app fills the screen and the page itself never scrolls', async ({ page }) => {
  await page.goto('/accounts/cove');
  const fits = () =>
    page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight && document.body.scrollHeight <= window.innerHeight);
  expect(await fits()).toBe(true);
  // All three panels are on screen at once on a wide display.
  for (const name of ['Signals', 'Hypotheses', 'Plan']) {
    await expect(page.getByRole('region', { name })).toBeInViewport();
  }
  // Secondary content opens in a sheet instead of pushing the page down.
  await page.getByRole('button', { name: 'Guide' }).click();
  await expect(page.getByRole('dialog', { name: /Where do your two interventions go/ })).toBeVisible();
  expect(await fits()).toBe(true);
});

/** An iPhone 15: 393 by 852 points when installed, about 659 tall inside Safari. */
for (const [label, height] of [
  ['installed', 852],
  ['in the browser', 659],
] as const) {
  test(`on an iPhone 15 (${label}) every screen fits without the page scrolling`, async ({ page }) => {
    await page.setViewportSize({ width: 393, height });
    const overflow = () =>
      page.evaluate(() => ({
        x: document.documentElement.scrollWidth - window.innerWidth,
        y: document.documentElement.scrollHeight - window.innerHeight,
      }));

    await page.goto('/');
    expect(await overflow()).toEqual({ x: 0, y: 0 });
    // The five filters sit on one row, none cut off.
    for (const name of ['All', 'Act now', 'Needs information', 'Watch', 'On track']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    }

    for (const id of ['cove', 'drift', 'beacon']) {
      await page.goto(`/accounts/${id}`);
      expect(await overflow()).toEqual({ x: 0, y: 0 });
      // Header, tabs, the open panel and the tab bar are all on screen at once.
      await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('tablist')).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('navigation', { name: 'Views' }).last()).toBeInViewport({ ratio: 1 });
      for (const tab of ['Signals', 'Hypotheses', 'Plan']) {
        await page.getByRole('tab', { name: tab }).click();
        const panel = page.getByRole('region', { name: tab });
        await expect(panel).toBeInViewport({ ratio: 1 });
        expect(await overflow()).toEqual({ x: 0, y: 0 });
      }
    }

    await page.goto('/owner');
    expect(await overflow()).toEqual({ x: 0, y: 0 });
  });
}

for (const width of [393, 360]) {
  test(`the tray in the header is never cut at ${width}px, even with four interventions`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/');
    const tray = page.getByRole('button', { name: /This week/ });
    /** Every part of the tray lies inside it, and the count is fully shown. */
    const intact = () =>
      tray.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const count = el.querySelector('strong')!.getBoundingClientRect();
        const tokens = [...el.querySelectorAll('[class*="token"]')].map((t) => t.getBoundingClientRect());
        return count.right <= box.right - 4 && tokens.every((t) => t.left >= box.left && t.right <= box.right);
      });

    await expect(tray).toContainText('0 of 2');
    expect(await intact()).toBe(true);

    await tray.click();
    const week = page.getByRole('dialog', { name: 'This week' });
    await week.getByRole('button', { name: 'One more intervention' }).click();
    await week.getByRole('button', { name: 'One more intervention' }).click();
    await page.keyboard.press('Escape');
    await expect(week).toBeHidden();
    await expect(tray).toContainText('0 of 4');
    expect(await intact()).toBe(true);
  });
}

test('on a phone the three panels are tabs and forms rise as a drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/accounts/beacon');
  await expect(page.getByRole('region', { name: 'Signals' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Plan' })).toBeHidden();

  await page.getByRole('tab', { name: 'Plan' }).click();
  await expect(page.getByRole('region', { name: 'Plan' })).toBeVisible();
  await page.getByRole('button', { name: 'Plan this account' }).click();
  const sheet = page.getByRole('dialog', { name: 'Plan for Beacon' });
  await expect(sheet).toBeVisible();
  // A drawer: full width, resting on the bottom edge.
  await page.waitForTimeout(500);
  const box = (await sheet.boundingBox())!;
  expect(Math.round(box.width)).toBe(390);
  expect(Math.round(box.y + box.height)).toBe(844);
});

test('on a tablet the account header is compact and nothing in it overlaps', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/accounts/beacon');
  expect(
    await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - window.innerWidth,
      y: document.documentElement.scrollHeight - window.innerHeight,
    })),
  ).toEqual({ x: 0, y: 0 });

  // The queue stays beside the account, and the panels are tabs.
  await expect(page.getByRole('complementary', { name: 'Account queue' })).toBeVisible();
  await expect(page.getByRole('tablist')).toBeVisible();

  // No two parts of the header share the same space.
  const boxes = await page.evaluate(() => {
    const head = document.querySelector('article header')!;
    const parts = [
      head.querySelector('h1'),
      head.querySelector('button'),
      head.querySelector('dl'),
      head.querySelector('[role="img"]'),
      [...head.querySelectorAll('button')].at(-1),
    ].filter(Boolean) as Element[];
    return parts.map((el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, r: b.right, t: b.top, b: b.bottom };
    });
  });
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      const overlap = a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
      expect(overlap, `header parts ${i} and ${j} overlap`).toBe(false);
    }
  }
});
