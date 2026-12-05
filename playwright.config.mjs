import { defineConfig } from '@playwright/test';

const externalUrl = process.env.AGORA_BASE_URL;
const fallbackPort = Number(process.env.AGORA_TEST_PORT || 4179);
const baseURL = externalUrl || `http://127.0.0.1:${fallbackPort}`;

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.js/,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 2,
  timeout: 30_000,
  expect: {
    timeout: 5_000,
  },
  reporter: [['list']],
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 10_000,
    ...(process.env.CHROME
      ? { executablePath: process.env.CHROME }
      : { channel: 'chrome' }),
    launchOptions: {
      args: ['--disable-backgrounding-occluded-windows'],
    },
  },
  ...(externalUrl
    ? {}
    : {
        webServer: {
          command: `node ui/house-kit/tools/serve.mjs ${fallbackPort}`,
          url: `${baseURL}/index.html`,
          reuseExistingServer: false,
          timeout: 15_000,
        },
      }),
});
