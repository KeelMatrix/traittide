import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { ExperimentResult } from '../src/engine/types';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('draws one seed per creation and retains it through previews, resize and workspace changes', async ({ page }) => {
  await page.addInitScript(() => {
    let draws = 0;
    const original = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = array => {
      if (array instanceof Uint32Array && array.length === 1) { array[0] = ++draws; return array; }
      return original(array);
    };
    Object.assign(window, { seedDraws: () => draws });
  });
  const draws = () => page.evaluate(() => (window as unknown as { seedDraws(): number }).seedDraws());
  await page.goto('./');
  await expect(button(page, 'Start this world')).toBeEnabled();
  expect(await draws()).toBe(1);
  await page.setViewportSize({ width: 600, height: 700 });
  await button(page, 'Drylands').click();
  await expect(button(page, 'Start this world')).toBeEnabled();
  await page.getByText('World details', { exact: true }).click();
  const id = await page.getByTestId('world-id').innerText();
  expect(id).toMatch(/^hab1-[0-9a-f]{8}$/);
  await button(page, 'Lab').click();
  await button(page, 'Living Worlds').click();
  await expect(page.getByTestId('world-id')).toHaveText(id);
  expect(await draws()).toBe(1);
  await button(page, 'New seed').click();
  await expect(button(page, 'Start this world')).toBeEnabled();
  await expect(page.getByTestId('world-id')).not.toHaveText(id);
  expect(await draws()).toBe(2);
});

test('starts the previewed habitat, follows a creature and replays the downloaded evidence', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.setViewportSize({ width: 1410, height: 970 });
  await page.goto('./');
  await page.getByText('Advanced seed', { exact: true }).click();
  await page.getByLabel('World seed').fill('0');
  await button(page, 'Preview seed').click();
  await expect(page.getByText('Preview ready', { exact: true })).toBeVisible();
  await page.getByText('Advanced seed', { exact: true }).click();
  await page.screenshot({ path: info.outputPath('meadow-preview.png'), fullPage: true });
  await button(page, 'Wetlands').focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Wetlands')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Start this world')).toBeEnabled();
  await page.getByText('World details', { exact: true }).click();
  const identity = await page.getByTestId('world-id').innerText();
  expect(identity).toMatch(/^hab1-[0-9a-f]{8}$/);
  await button(page, 'Start this world').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Wetlands' })).toBeVisible();
  await expect(page.getByTestId('world-id')).toHaveText(identity);
  await expect.poll(async () => Number(await page.getByTestId('tick').innerText())).toBeGreaterThan(1);
  await button(page, 'Pause simulation').click();
  await expect(button(page, 'Resume simulation')).toBeVisible();
  const tick = Number(await page.getByTestId('tick').innerText());
  await button(page, 'Single step').click();
  await expect(page.getByTestId('tick')).toHaveText(String(tick + 1));
  await button(page, 'Inspect a creature').click();
  await button(page, 'Follow creature').click();
  await expect(button(page, 'Stop following')).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Playback speed').selectOption('2');
  await expect(page.getByLabel('Playback speed')).toHaveValue('2');
  await expect(page.locator('.performance')).toContainText('165%');
  await page.setViewportSize({ width: 1380, height: 970 });
  await expect(page.locator('.performance')).toContainText('165%');
  await page.screenshot({ path: info.outputPath('wetlands-live.png'), fullPage: true });
  await button(page, 'Lab').click();
  await expect(page.getByRole('heading', { name: 'Lineage observatory' })).toBeVisible();
  await expect(page.getByTestId('tick')).toHaveText(String(tick + 1));
  await button(page, 'Living Worlds').click();
  await expect(page.getByTestId('world-id')).toHaveText(identity);
  await button(page, 'Choose another world').click();
  await button(page, 'Drylands').click();
  await expect(button(page, 'Start this world')).toBeEnabled();
  await expect(page.getByTestId('world-id')).not.toHaveText(identity);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath('drylands-mobile.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await button(page, 'Return to current world').click();
  await expect(page.getByTestId('tick')).toHaveText(String(tick + 1));
  const downloaded = page.waitForEvent('download');
  await button(page, 'Export result').click();
  const file = info.outputPath('living-result.json');
  await (await downloaded).saveAs(file);
  const saved: ExperimentResult = JSON.parse(readFileSync(file, 'utf8'));
  expect(saved.config.seed).toBe(0);
  expect(saved.config.world.habitat).toEqual({ version: 1, biome: 'wetlands' });
  expect(saved.worldId).toBe(identity);
  const replay = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', 'scripts/headless.ts', '--input', file], { encoding: 'utf8' }));
  expect({ ...replay, createdAt: saved.createdAt }).toEqual(saved);
  page.once('dialog', dialog => dialog.accept());
  await button(page, 'Restart this world').click();
  await expect(button(page, 'Pause simulation')).toBeVisible();
  await expect(page.getByTestId('world-id')).toHaveText(identity);
  await expect(page.getByRole('heading', { name: 'Creature observer' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('cancels and supersedes delayed preview replies, then recovers a failed preview worker', async ({ page }) => {
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    const held: (() => void)[] = [];
    Object.assign(window, { releasePreview: () => held.splice(0).forEach(release => release()) });
    Worker.prototype.postMessage = function (payload, options?: Transferable[] | StructuredSerializeOptions) {
      if (payload.config?.world?.habitat && payload.id && !payload.type &&
          ['meadow', 'drylands'].includes(payload.config.world.habitat.biome)) {
        const receive = this.onmessage;
        // Model an already-queued reply that arrives even after worker termination.
        held.push(() => receive?.call(this, new MessageEvent('message', { data: { id: payload.id, error: 'Obsolete reply' } })));
        return;
      }
      send.call(this, payload, Array.isArray(options) ? { transfer: options } : options);
    };
  });
  await page.goto('./');
  await button(page, 'Cancel preview').click();
  await expect(page.getByText('Preview cancelled.')).toBeVisible();
  await button(page, 'Drylands').click();
  await expect(button(page, 'Cancel preview')).toBeVisible();
  const worker = /\/assets\/WorldPreviewWorker-[^/]+\.js$/;
  await page.route(worker, route => route.abort());
  await button(page, 'Wetlands').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.unroute(worker);
  await button(page, 'Retry preview').click();
  await expect(button(page, 'Start this world')).toBeEnabled();
  await page.getByText('World details', { exact: true }).click();
  const id = await page.getByTestId('world-id').innerText();
  expect(id).toMatch(/^hab1-[0-9a-f]{8}$/);
  await page.evaluate(() => (window as unknown as { releasePreview(): void }).releasePreview());
  await expect(page.getByTestId('world-id')).toHaveText(id);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
