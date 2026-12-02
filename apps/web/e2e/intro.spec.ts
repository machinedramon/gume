import { expect, test } from '@playwright/test';

/** The opening sequence. These tests start with nothing in storage. */

const intro = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: 'Gume intro' });

test('the intro plays by itself, once', async ({ page }) => {
  await page.goto('/');
  // It does not ask: it is already playing, and it ends on its own.
  await expect(intro(page)).toBeVisible();
  await expect(intro(page).getByRole('button', { name: 'Enter' })).toHaveCount(0);
  await expect(intro(page)).toBeHidden({ timeout: 6000 });
  await expect(page.getByRole('heading', { name: 'Cove', level: 1 })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Cove', level: 1 })).toBeVisible();
  await expect(intro(page)).toBeHidden();
});

test('a tap or a key skips the intro, and it can be replayed from the guide', async ({ page }) => {
  await page.goto('/');
  await expect(intro(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(intro(page)).toBeHidden({ timeout: 1000 });

  await page.getByRole('button', { name: 'Guide' }).click();
  await page.getByRole('button', { name: 'Replay the intro' }).click();
  await expect(intro(page)).toBeVisible();
  await page.mouse.click(200, 200);
  await expect(intro(page)).toBeHidden({ timeout: 1000 });
});

test('people who ask for reduced motion never see the intro', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Cove', level: 1 })).toBeVisible();
  await expect(intro(page)).toBeHidden();
});

test('the installed app plays the intro on every launch, but not on a reload', async ({ browser }) => {
  /** Makes the page believe it is running as an installed app. */
  const asInstalled = () => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query.includes('display-mode: standalone')
        ? ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList)
        : real(query);
  };

  // Two launches: each is a new session of the same installed app.
  for (const launch of [1, 2]) {
    const context = await browser.newContext();
    await context.addInitScript(asInstalled);
    // It was seen long ago in a browser tab; that must not silence the installed app.
    await context.addInitScript(() => localStorage.setItem('gume/intro', 'seen'));
    const page = await context.newPage();
    await page.goto('/');
    await expect(intro(page), `launch ${launch}`).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(intro(page)).toBeHidden({ timeout: 1000 });

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Cove', level: 1 })).toBeVisible();
    await expect(intro(page), 'after a reload in the same launch').toBeHidden();
    await context.close();
  }
});
