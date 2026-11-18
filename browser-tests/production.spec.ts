import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { StudyReport } from '../src/experiments/Study';

declare global { interface Window { animationCallbacks: number } }

function cli(args: string[]) {
  return execFileSync(process.execPath, ['--import', 'tsx', ...args], { encoding: 'utf8', timeout: 20_000 });
}
function deterministic(report: StudyReport) {
  return { ...report, runs: report.runs.map(run => ({ ...run, result: { ...run.result, createdAt: '' } })) };
}
async function openStudy(page: Page) {
  await page.getByRole('button', { name: /^Experiments/ }).click();
  await page.getByRole('button', { name: /^Paired study/ }).click();
}
async function ready(page: Page) {
  await page.goto('./');
  await expect(page.getByText('Worker connected', { exact: false }).last()).toBeVisible();
}
test('production module worker, idle frames, draft/apply, lineage actions and headless replay', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => {
    const hook = window;
    hook.animationCallbacks = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => raf(time => {
      hook.animationCallbacks++;
      callback(time);
    });
  });
  await ready(page);
  await page.getByRole('button', { name: 'Pause simulation', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resume simulation' })).toBeVisible();
  const tick = page.getByTestId('tick');
  const pausedTick = Number((await tick.innerText()).replaceAll(',', ''));
  await page.getByRole('button', { name: 'Single step', exact: true }).click();
  await expect(tick).toHaveText((pausedTick + 1).toLocaleString('en-US'));
  await page.getByRole('button', { name: 'Restart experiment', exact: true }).click();
  await expect(tick).toHaveText('0');
  await expect.poll(async () => {
    const count = () => page.evaluate(() => window.animationCallbacks);
    const before = await count();
    await page.waitForTimeout(300);
    return (await count()) - before;
  }).toBe(0);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'FORAGER POLICY' })).toHaveValue('forager');
  await page.getByRole('combobox', { name: 'FORAGER POLICY' }).selectOption('heritable-forager');
  await expect(page.getByRole('heading', { name: 'Lineage observatory' })).toHaveCount(0);
  await page.getByRole('button', { name: /Apply & restart/ }).click();
  await expect(page.getByRole('heading', { name: 'Lineage observatory' })).toBeVisible();
  await page.getByRole('button', { name: 'Inspect member of lineage 1', exact: true }).click();
  await expect(page.getByText('Lineage #1 highlighted', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Single step', exact: true }).click();
  await expect(tick).toHaveText('1');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const resultPath = info.outputPath('browser-result.json');
  await (await download).saveAs(resultPath);
  const result = JSON.parse(readFileSync(resultPath, 'utf8'));
  const replay = JSON.parse(cli(['scripts/headless.ts', '--input', resultPath]));
  expect(replay.stateHash).toBe(result.stateHash);
  expect(replay.genetics).toEqual(result.genetics);
  expect(errors).toEqual([]);
});

test('cancel, restart, export, import and reproduce a study without resetting the live experiment', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await ready(page);
  await page.getByRole('button', { name: 'Pause simulation', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resume simulation' })).toBeVisible();
  const activeTick = await page.getByTestId('tick').innerText();
  await openStudy(page);
  await page.getByLabel('Ticks per condition').fill('2400');
  await page.getByRole('button', { name: 'Start study', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel study', exact: true }).click();
  await expect(page.getByText(/Cancelled · .* conditions complete/)).toBeVisible();
  await expect(page.getByTestId('tick')).toHaveText(activeTick);
  await page.getByLabel('Study seeds').fill('42,42');
  await page.getByRole('button', { name: 'Start new study' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'unique' })).toBeVisible();
  await page.getByLabel('Study seeds').fill('42,43');
  await page.getByLabel('Ticks per condition').fill('90');
  await page.getByLabel('Starting population').fill('30');
  await page.getByLabel(/Include isogenic reference/).check();
  await page.getByRole('button', { name: 'Start new study' }).click();
  await expect(page.getByText('Completed · 6 of 6 conditions complete')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export study JSON' }).click();
  const file = info.outputPath('study.json');
  await (await download).saveAs(file);
  const browser = JSON.parse(readFileSync(file, 'utf8'));
  const terminal = JSON.parse(cli(['scripts/natural-selection.ts', '--scenario', 'cooperation', '--seeds', '42,43',
    '--ticks', '90', '--population', '30', '--isogenic', '--stdout']));
  expect(deterministic(browser)).toEqual(deterministic(terminal));
  await page.getByLabel('Import study JSON').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"traittide-study","version":5}') });
  await expect(page.getByRole('alert').filter({ hasText: 'Unsupported study' })).toBeVisible();
  await page.getByLabel('Import study JSON').setInputFiles(file);
  await expect(page.getByRole('alert').filter({ hasText: 'Unsupported study' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reproduce study' }).click();
  await expect(page.getByText('Verified 6 saved fingerprints.')).toBeVisible();
  await expect(page.getByTestId('tick')).toHaveText(activeTick);
  expect(errors).toEqual([]);
});

test('startup failure can be recovered and narrow notebook keeps keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const worker = /\/assets\/SimulationWorker-[^/]+\.js$/;
  await page.route(worker, route => route.abort());
  await page.goto('./');
  await expect(page.getByRole('alert').filter({ hasText: 'worker stopped' })).toBeVisible();
  await page.unroute(worker);
  await page.getByRole('button', { name: 'Restart simulation worker', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resume simulation', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Agent inspector', exact: true })).toBeVisible();
  const notebook = page.getByRole('button', { name: /^Experiments/ });
  await notebook.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Close experiments' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('dialog').locator(':focus')).toBeVisible();
  await page.getByRole('button', { name: 'Paired study', exact: true }).click();
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
  await page.keyboard.press('Escape');
  await expect(notebook).toBeFocused();
  await page.getByLabel('Import experiment JSON').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{') });
  await expect(page.getByRole('alert').filter({ hasText: 'valid JSON' })).toBeVisible();
  await page.getByRole('button', { name: 'Single step', exact: true }).click();
  await expect(page.getByTestId('tick')).toHaveText('1');
});

test('only the latest study import can update evidence or setup', async ({ page }) => {
  const seedReport = (seed: number) => {
    const report = JSON.parse(cli(['scripts/natural-selection.ts', '--scenario', 'cooperation',
      '--seeds', String(seed), '--population', '12', '--ticks', '10', '--stdout'])) as StudyReport;
    return Buffer.from(JSON.stringify(report));
  };
  const older = seedReport(901), newer = seedReport(902);
  await page.addInitScript(() => {
    const pending = new Map<string, () => void>();
    const original = File.prototype.text;
    File.prototype.text = function () {
      if (!this.name.startsWith('held-')) return original.call(this);
      return new Promise<void>(resolve => pending.set(this.name, resolve)).then(() => original.call(this));
    };
    Object.assign(window, { releaseStudyFile: (name: string) => {
      const release = pending.get(name);
      if (!release) throw new Error('Expected pending file ' + name);
      pending.delete(name);
      release();
    } });
  });
  await ready(page);
  await openStudy(page);
  const choose = (name: string, buffer: Buffer) => page.getByLabel('Import study JSON').setInputFiles({ name, mimeType: 'application/json', buffer });
  const release = (name: string) => page.evaluate(name => (window as unknown as { releaseStudyFile(name: string): void }).releaseStudyFile(name), name);
  const seeds = page.getByLabel('Study seeds');
  await choose('held-old.json', older);
  await expect(page.getByRole('status').filter({ hasText: 'Reading study file' })).toBeVisible();
  await choose('new.json', newer);
  await expect(seeds).toHaveValue('902');
  await release('held-old.json');
  await choose('broken.json', Buffer.from('{'));
  await expect(page.getByRole('alert').filter({ hasText: 'Study import failed' })).toBeVisible();
  await expect(seeds).toHaveValue('902');
  await expect(page.getByRole('button', { name: 'Export result for seed 902, Mutation enabled' })).toBeVisible();

  await choose('held-vs-start.json', older);
  await seeds.fill('903');
  await page.getByRole('button', { name: 'Start new study' }).click();
  await expect(page.getByRole('button', { name: 'Export result for seed 903, Mutation enabled' })).toBeVisible();
  await release('held-vs-start.json');
  await expect(seeds).toHaveValue('903');

  await choose('held-vs-close.json', older);
  await page.getByRole('button', { name: 'Close experiments' }).click();
  await release('held-vs-close.json');
  await openStudy(page);
  await expect(seeds).toHaveValue('903');
  await expect(page.getByRole('status').filter({ hasText: 'Reading study file' })).toHaveCount(0);
});
