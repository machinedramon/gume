import { defineConfig } from '@playwright/test';

/**
 * Runs against a production build served locally, or against any deployed
 * copy: `E2E_BASE_URL=https://example.com npm run e2e`.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:4173';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  reporter: 'list',
  use: { baseURL, viewport: { width: 1440, height: 900 } },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'npm run build && npx rsbuild preview --port 4173',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
