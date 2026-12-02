import { expect, test, type Page } from '@playwright/test';

/**
 * The app as an app: themes, this week's capacity, sheets, motion-related
 * structure, installability and offline use.
 */

test.beforeEach(async ({ page }) => {
  // The intro has its own tests; everywhere else it is already seen.
  await page.addInitScript(() => localStorage.setItem('gume/intro', 'seen'));
});

const row = (page: Page, name: string) => page.getByRole('link', { name: new RegExp(`^${name} `) });

test('the theme can be switched and the choice survives a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await paper();

  await page.getByRole('button', { name: 'Switch to the dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await paper()).not.toBe(light);

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Switch to the light theme' })).toBeVisible();
});

test('with no choice stored, the theme follows the system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('this week’s capacity can be changed, and the suggestions follow', async ({ page }) => {
  await page.goto('/');
  await expect(row(page, 'Beacon')).toContainText('Not suggested:');

  await page.getByRole('button', { name: /This week/ }).click();
  const week = page.getByRole('dialog', { name: 'This week' });
  await week.getByRole('button', { name: 'One more intervention' }).click();
  // A change made inside an open sheet must not start a view transition:
  // the queue rows would be painted on top of the sheet.
  expect(await page.evaluate(() => document.documentElement.matches(':active-view-transition'))).toBe(false);
  await expect(week.getByRole('status')).toHaveText('3');
  await expect(week).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.getByText('0 of 3 interventions committed')).toBeVisible();
  await expect(row(page, 'Beacon')).toContainText('Suggested:');

  // It cannot go below what is already committed.
  await page.goto('/accounts/cove');
  await page.getByRole('button', { name: 'Plan this account' }).click();
  await page.getByRole('radio', { name: /Escalate the support issue/ }).check();
  await page.getByLabel('Next follow-up date').fill('2026-12-05');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await page.getByRole('button', { name: /This week/ }).click();
  for (let i = 0; i < 3; i += 1) await week.getByRole('button', { name: 'One fewer intervention' }).click();
  await expect(week).toContainText('already committed');
  await expect(week.getByRole('status').first()).toHaveText('1');
});

test('a sheet closes with Escape, with the X and with a click outside', async ({ page }) => {
  await page.goto('/');
  const guide = page.getByRole('dialog', { name: /Where do your two interventions go/ });
  const open = () => page.getByRole('button', { name: 'Guide' }).click();

  await open();
  await expect(guide).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();

  await open();
  await guide.getByRole('button', { name: 'Close' }).click();
  await expect(guide).toBeHidden();

  await open();
  await expect(guide).toBeVisible();
  await page.mouse.click(8, 8);
  await expect(guide).toBeHidden();
});

test('a status filter shows only its accounts and keeps its place in the address', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Needs information' }).click();
  await expect(page).toHaveURL(/status=needs_info/);
  await expect(page.getByRole('complementary', { name: 'Account queue' }).getByRole('link')).toHaveCount(1);
  await expect(row(page, 'Drift')).toBeVisible();

  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Account queue' }).getByRole('link')).toHaveCount(6);
});

test('on a phone the tab bar stays put, and a drawer can be pulled down to close', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const tabbar = page.getByRole('navigation', { name: 'Views' }).last();
  await expect(tabbar).toBeVisible();
  const before = await tabbar.boundingBox();

  await tabbar.getByRole('link', { name: 'Owner' }).click();
  await expect(page.getByRole('heading', { name: 'Account owner view' })).toBeVisible();
  await expect(tabbar).toBeVisible();
  expect(await tabbar.boundingBox()).toEqual(before);
  await expect(tabbar.getByRole('link', { name: 'Owner' })).toHaveAttribute('aria-current', 'page');

  // Pull the guide drawer down by its header.
  await tabbar.getByRole('button', { name: 'Guide' }).click();
  const guide = page.getByRole('dialog', { name: /Where do your two interventions go/ });
  await expect(guide).toBeVisible();
  await page.waitForTimeout(500);
  const title = (await guide.getByRole('heading', { level: 2 }).boundingBox())!;
  await page.mouse.move(title.x + 20, title.y + 8);
  await page.mouse.down();
  await page.mouse.move(title.x + 20, title.y + 120, { steps: 6 });
  await page.mouse.move(title.x + 20, title.y + 260, { steps: 6 });
  await page.mouse.up();
  await expect(guide).toBeHidden();
});

test('the app can be installed and opens with no network', async ({ page, context, baseURL }) => {
  test.skip(!!process.env.E2E_BASE_URL && !baseURL?.startsWith('https'), 'service workers need https or localhost');
  await page.goto('/');

  const manifest = await page.evaluate(async () => {
    const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href;
    return (await fetch(href)).json();
  });
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.map((icon: { purpose: string }) => icon.purpose)).toContain('maskable');
  for (const icon of manifest.icons as Array<{ src: string }>) {
    expect((await page.request.get(icon.src)).ok()).toBe(true);
  }

  // Wait until the service worker has stored the app and controls the page.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  await page.goto('/accounts/drift');
  await expect(page.getByRole('heading', { name: 'Drift', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Signals' })).toContainText('This is not the same as 0% usage');
  await context.setOffline(false);
});

test('actions are answered with a moment drawn in the mark’s shapes', async ({ page }) => {
  await page.goto('/accounts/cove');
  const mark = page.getByRole('link', { name: /Gume, renewal workbench/ }).locator('svg');
  const burst = (kind: string) => page.locator(`[class*="burst"][class*="${kind}"]`);

  // Committing an intervention: a shock wave where the token lands, and the mark beats.
  await page.getByRole('button', { name: 'Plan this account' }).click();
  await page.getByRole('radio', { name: /Escalate the support issue/ }).check();
  await page.getByLabel('Next follow-up date').fill('2026-12-05');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(burst('decision').first()).toBeAttached();
  await expect(mark).toHaveAttribute('data-moment', 'decided');
  // A moment is brief: it clears itself.
  await expect(burst('decision')).toHaveCount(0, { timeout: 5000 });
  await expect(mark).not.toHaveAttribute('data-moment', /.+/);

  // Resolving the issue: the account leaves "act now", and a ring closes in.
  await page.getByRole('button', { name: 'Mark resolved' }).click();
  await expect(burst('settled').first()).toBeAttached();
  await expect(mark).toHaveAttribute('data-moment', 'open');

  // A reading that stops being unknown sheds its hatching.
  await page.goto('/accounts/drift');
  await page.getByRole('button', { name: 'Update adoption' }).click();
  await page.getByLabel('Adoption reading').selectOption('known');
  await page.getByLabel('Weekly active licensed users (%)').fill('25');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.locator('[class*="learned"]').first()).toBeAttached();
  await expect(burst('raised').first()).toBeAttached();
});

test('with reduced motion there are no moments', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/accounts/cove');
  await page.getByRole('button', { name: 'Plan this account' }).click();
  await page.getByRole('radio', { name: /Escalate the support issue/ }).check();
  await page.getByLabel('Next follow-up date').fill('2026-12-05');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByRole('region', { name: 'Plan' })).toContainText('Plan saved');
  await expect(page.locator('[class*="burst"]')).toHaveCount(0);
});

test('on a phone the guide is one tidy column, and sheets never stack', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto('/accounts/beacon');

  // From the reasons drawer, "How it works" replaces it with the guide.
  await page.getByRole('button', { name: /Why “Act now”/ }).click();
  await expect(page.getByRole('dialog', { name: 'Why Beacon is here' })).toBeVisible();
  await page.getByRole('button', { name: /How it works/ }).click();
  const guide = page.getByRole('dialog', { name: /Where do your two interventions go/ });
  await expect(guide).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(1);

  // The three opening cards are stacked, each as wide as the others, inside the sheet.
  const cards = await guide.locator('[class^="axis-"]').evaluateAll((els) =>
    els.map((el) => {
      const b = el.getBoundingClientRect();
      return { left: Math.round(b.left), width: Math.round(b.width), right: Math.round(b.right) };
    }),
  );
  expect(cards).toHaveLength(3);
  expect(new Set(cards.map((c) => c.left)).size).toBe(1);
  expect(new Set(cards.map((c) => c.width)).size).toBe(1);
  expect(cards[0]!.right).toBeLessThanOrEqual(393);
  expect(await guide.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('when the browser offers to install, a card offers it, and "Not now" is remembered', async ({ page }) => {
  await page.goto('/');
  const card = page.getByRole('dialog', { name: 'Install Gume' });
  await expect(card).toBeHidden();

  // The browser's own signal that the app can be installed.
  const offer = () =>
    page.evaluate(() => {
      const event = new Event('beforeinstallprompt') as Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };
      event.prompt = async () => {
        (window as unknown as { __prompted: boolean }).__prompted = true;
      };
      event.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(event);
    });

  await offer();
  await expect(card).toBeVisible({ timeout: 6000 });
  await card.getByRole('button', { name: 'Install', exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __prompted?: boolean }).__prompted)).toBe(true);
  await expect(card).toBeHidden();

  await offer();
  await expect(card).toBeVisible({ timeout: 6000 });
  await card.getByRole('button', { name: 'Not now' }).click();
  await expect(card).toBeHidden();

  // Declined: it does not come back on the next visit.
  await page.reload();
  await offer();
  await page.waitForTimeout(3500);
  await expect(card).toBeHidden();
});

test('the manifest carries presentation images for wide and narrow screens', async ({ page }) => {
  await page.goto('/');
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href;
    return (await fetch(href)).json();
  });
  const shots = manifest.screenshots as Array<{ src: string; sizes: string; form_factor: string; label: string }>;
  for (const kind of ['wide', 'narrow']) {
    const group = shots.filter((s) => s.form_factor === kind);
    expect(group.length).toBe(5);
    // Browsers require one aspect ratio per kind.
    expect(new Set(group.map((s) => s.sizes)).size).toBe(1);
  }
  for (const shot of shots) {
    expect(shot.label.length).toBeGreaterThan(10);
    const response = await page.request.get(shot.src);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('image/png');
  }
});
