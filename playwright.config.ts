import { defineConfig } from '@playwright/test';

const external = process.env.TRAITTIDE_TEST_URL;
const local = 'http://127.0.0.1:49373/traittide/';
export default defineConfig({
  testDir: './browser-tests',
  workers: 1,
  timeout: 45_000,
  use: { baseURL: external ?? local, browserName: 'chromium', viewport: { width: 1280, height: 900 } },
  webServer: external ? undefined : {
    command: 'node scripts/serve.mjs --port 49373 --base /traittide/',
    url: local,
    reuseExistingServer: false,
  },
});
