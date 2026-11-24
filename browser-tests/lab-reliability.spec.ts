import { expect, test } from '@playwright/test';
import { DEFAULT_CONFIG } from '../src/experiments/config';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const original = File.prototype.text;
    const held = new Map<string, () => void>();
    Object.assign(window, { release: (name: string) => held.get(name)?.() });
    File.prototype.text = async function () {
      if (this.name.startsWith('held')) await new Promise<void>(resolve => held.set(this.name, resolve));
      return original.call(this);
    };
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Lab', exact: true }).click();
  await expect(page.getByText('Worker connected', { exact: false }).last()).toBeVisible();
});

test('Lab import keeps the newest selection and ignores obsolete reads after restart', async ({ page }) => {
  const input = page.getByLabel('Import experiment JSON');
  const choose = (name: string, data: string) => input.setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(data) });
  const release = async (name: string) => page.evaluate(async file => {
    (window as unknown as { release(name: string): void }).release(file);
    await new Promise(resolve => setTimeout(resolve, 25));
  }, name);
  const config = (seed: number) => JSON.stringify({ ...DEFAULT_CONFIG, seed });
  await choose('held-old.json', config(111));
  await choose('new.json', config(222));
  await expect(page.locator('#seed')).toHaveValue('222');
  await release('held-old.json');
  expect(await page.locator('#seed').inputValue()).toBe('222');
  await choose('held-error.json', '{');
  await page.getByRole('button', { name: 'Restart experiment', exact: true }).click();
  await release('held-error.json');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Lab keeps a failed save exportable and visibly unsaved', async ({ page }) => {
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); };
  });
  await page.getByRole('button', { name: 'Save run', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Export JSON');
  await expect(page.getByText(/Run saved/)).toHaveCount(0);
  await page.getByRole('button', { name: /^Experiments/ }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Unsaved' })).toHaveCount(1);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export run 1 JSON' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
});

test('Lab renders measurement symbols and transport hints correctly', async ({ page }) => {
  await expect(page.getByRole('button', { name: '2×', exact: true })).toBeVisible();
  await expect(page.locator('.world-title')).toContainText('×');
  await expect(page.locator('.metric-strip .negative').last()).toContainText('−');
  await expect(page.locator('.app-footer')).toContainText('Fixed Δt');
  await expect(page.getByTitle('Space · pause/resume')).toBeVisible();
});

