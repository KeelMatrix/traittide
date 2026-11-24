import assert from 'node:assert/strict';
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
  if (process.argv.includes('--idle')) {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      window.idleCounts = { frames: 0, messages: 0 };
      const frame = window.requestAnimationFrame;
      window.requestAnimationFrame = callback => frame.call(window, time => { window.idleCounts.frames++; callback(time); });
      const NativeWorker = Worker;
      window.Worker = class extends NativeWorker {
        constructor(...args) { super(...args); this.addEventListener('message', () => { window.idleCounts.messages++; }); }
      };
    });
    await page.goto(url);
    const button = name => page.getByRole('button', { name, exact: true });
    await button('Try a challenge').click();
    await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Meadow refuge', exact: true }) })
      .getByRole('button', { name: 'Start challenge', exact: true }).click();
    async function sample(state) {
      const counts = await page.evaluate(async () => {
        // A newly mounted map can draw once after its initial ResizeObserver callback.
        // Require quiescence before measuring, and fail if scheduling never settles.
        const deadline = performance.now() + 1500;
        for (;;) {
          const initial = { ...window.idleCounts };
          await new Promise(resolve => setTimeout(resolve, 120));
          if (initial.frames === window.idleCounts.frames && initial.messages === window.idleCounts.messages) break;
          if (performance.now() >= deadline) throw new Error('The rescue scene did not settle.');
        }
        const before = { ...window.idleCounts };
        await new Promise(resolve => setTimeout(resolve, 400));
        return { frames: window.idleCounts.frames - before.frames, messages: window.idleCounts.messages - before.messages };
      });
      console.log(JSON.stringify({ state, milliseconds: 400, ...counts }));
      assert.deepEqual(counts, { frames: 0, messages: 0 });
    }
    await button('Inspect').waitFor();
    await sample('ready');
    await button('Plant food').click();
    await page.getByText('Choose a cell by number', { exact: true }).click();
    await page.getByLabel('Column', { exact: true }).fill('2');
    await page.getByLabel('Row', { exact: true }).fill('11');
    await button('Apply to cell').click();
    await page.getByLabel('Playback speed').selectOption('5');
    await button('Run').click();
    await page.getByText('Saved in this browser', { exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Rescue succeeded' }).waitFor();
    await sample('succeeded');
    await page.close();
  }
} finally { lines.close(); await browser?.close(); server.kill(); }
