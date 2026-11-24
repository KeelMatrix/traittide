import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { stat } from 'node:fs/promises';

// Compare local production builds with a fresh context and one browser at a time.
const root = process.argv[2];
if (!root || !(await stat(root)).isDirectory()) throw new Error('Pass the path to a built application.');
const server = spawn(process.execPath, ['scripts/serve.mjs', '--port', '0', '--host', '127.0.0.1', '--base', '/traittide/', '--root', root], { stdio: ['ignore','pipe','inherit'] });
const lines = createInterface({ input: server.stdout });
let browser;
try {
  const startup = AbortSignal.timeout(10000);
  const [line] = await once(lines, 'line', { signal: startup });
  if (!line.startsWith('TraitTide at http://127.0.0.1:')) throw new Error('Unexpected local server response.');
  const url = line.slice('TraitTide at '.length);
  browser = await chromium.launch();
  for (let i = 0; i < 3; i++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const files = new Map();
    context.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (path.includes('/assets/')) files.set(path.split('/').pop(), Number(response.headers()['content-length'] ?? 0));
    });
    await page.goto(url);
    await page.getByText('Preview ready', { exact: true }).waitFor();
    const navigation = await page.evaluate(() => ({
      domReadyMs: Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd),
      previewObservedMs: Math.round(performance.now()),
    }));
    console.log(JSON.stringify({ visit: i + 1, ...navigation, assetBytes: [...files.values()].reduce((a,b) => a+b,0), assets: Object.fromEntries(files) }));
    await context.close();
  }
} finally { lines.close(); await browser?.close(); server.kill(); }
