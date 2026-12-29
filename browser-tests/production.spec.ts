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
test('Living Worlds opens a paired study directly and returns focus to the Lab notebook', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  const study = page.getByRole('button', { name: 'Paired study', exact: true });
  await expect(study).toBeInViewport();
  await study.press('Enter');
  await expect(page.getByRole('heading', { name: 'Paired mutation study' })).toBeVisible();
  await expect(study).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Use mutation example' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Experiments/ })).toBeFocused();
});

async function ready(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Lab', exact: true }).click();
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
  const workerCount = page.workers().length;
  await page.getByLabel('Completed seed pair').selectOption('43');
  await expect(page.getByText('Hereditary outcomes for seed 43', { exact: true })).toBeVisible();
  expect(page.workers()).toHaveLength(workerCount);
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
  await page.getByRole('button', { name: 'Verify saved measurements' }).click();
  await expect(page.getByText(/6 of 6 saved conditions checked/)).toBeVisible();
  await expect(page.getByTestId('tick')).toHaveText(activeTick);
  expect(errors).toEqual([]);
});

test('startup failure can be recovered and narrow notebook keeps keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const worker = /\/assets\/SimulationWorker-[^/]+\.js$/;
  await page.route(worker, route => route.abort());
  await page.goto('./');
  await page.getByRole('button', { name: 'Lab', exact: true }).click();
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
      return original.call(this).then(text => new Promise<string>(resolve => pending.set(this.name, () => resolve(text))));
    };
    Object.assign(window, { hasHeldStudyFile: (name: string) => pending.has(name), releaseStudyFile: (name: string) => {
      const release = pending.get(name);
      if (!release) throw new Error('Expected pending file ' + name);
      pending.delete(name);
      release();
    } });
  });
  await ready(page);
  await openStudy(page);
  const choose = (name: string, buffer: Buffer) => page.getByLabel('Import study JSON').setInputFiles({ name, mimeType: 'application/json', buffer });
  const release = async (name: string) => {
    await page.waitForFunction(name => (window as unknown as { hasHeldStudyFile(name: string): boolean }).hasHeldStudyFile(name), name);
    await page.evaluate(async name => {
      (window as unknown as { releaseStudyFile(name: string): void }).releaseStudyFile(name);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }, name);
  };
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

  await choose('held-vs-verify.json', newer);
  await page.getByRole('button', { name: 'Verify saved measurements' }).click();
  await expect(page.getByText('Full measurement match.', { exact: true })).toBeVisible();
  await release('held-vs-verify.json');
  await expect(seeds).toHaveValue('903');

  await choose('held-vs-close.json', older);
  await page.getByRole('button', { name: 'Close experiments' }).click();
  await release('held-vs-close.json');
  await openStudy(page);
  await expect(seeds).toHaveValue('903');
  await expect(page.getByRole('status').filter({ hasText: 'Reading study file' })).toHaveCount(0);
});

test('mutation example shows inheritance and verifies saved measurements without replacing evidence', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Lab', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Agent inspector' })).toBeVisible();
  await openStudy(page);
  await page.getByRole('button', { name: 'Use mutation example' }).click();
  await page.getByRole('button', { name: 'Start study', exact: true }).click();
  await expect(page.getByText('Completed · 2 of 2 conditions complete')).toBeVisible();
  await expect(page.getByLabel('Completed seed pair')).toHaveValue('42');
  await expect(page.getByRole('img', { name: /Heritable forager population over time/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Genome diversity over time/ })).toBeVisible();
  const summary = page.getByRole('region', { name: 'Hereditary outcomes', exact: true });
  expect(await summary.getByRole('row', { name: /^Mutation enabled/ }).getByRole('cell').allTextContents()).toEqual(['15', '15', '9', '2', '15', '0']);
  await page.getByText('Sample values', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Pair sample table' }).getByRole('row')).toHaveCount(17);
  await page.getByText('Initial and final genes', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Gene summary table' }).getByRole('row')).toHaveCount(9);
  await page.getByText('Recorded founder lineages', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Founder lineage records' }).getByRole('row')).toHaveCount(13);
  const [width, client] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(width).toBeLessThanOrEqual(client);

  const save = async (button: string, name: string) => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: button, exact: true }).click();
    const path = info.outputPath(name);
    await (await download).saveAs(path);
    return JSON.parse(readFileSync(path, 'utf8')) as StudyReport;
  };
  const browser = await save('Export study JSON', 'mutation-study.json');
  const terminal = JSON.parse(cli(['scripts/natural-selection.ts', '--scenario', 'cooperation', '--seeds', '42', '--ticks', '900', '--population', '30', '--sample-interval', '60', '--stdout']));
  expect(deterministic(browser)).toEqual(deterministic(terminal));
  const genetics = browser.runs[0].result.genetics!.final;
  expect(genetics.heritableBirths).toBeGreaterThan(0);
  expect(genetics.mutatedOffspring).toBeGreaterThan(0);
  expect(genetics.maxGeneration).toBeGreaterThan(0);

  const edited = structuredClone(browser);
  edited.runs[0].result.summary.averageEnergy += 1;
  const upload = (report: StudyReport) => page.getByLabel('Import study JSON').setInputFiles({
    name: 'saved-study.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(report)),
  });
  await upload(edited);
  await expect(page.getByText('Imported evidence.')).toBeVisible();
  await page.getByRole('button', { name: 'Verify saved measurements' }).click();
  await expect(page.getByText('Measurement mismatch.', { exact: true })).toBeVisible();
  await expect(page.getByText('runs[0].result.summary.averageEnergy', { exact: true })).toBeVisible();
  await expect(page.getByText(/2 of 2 recomputed fingerprints matched/)).toBeVisible();
  expect(await save('Export study JSON', 'saved-edited-study.json')).toEqual(edited);
  const recomputed = await save('Export recomputed evidence', 'recomputed-study.json');
  expect(deterministic(recomputed)).toEqual(deterministic(browser));

  const partial: StudyReport = { ...browser, status: 'cancelled', runs: browser.runs.slice(0, 1) };
  await upload(partial);
  await expect(page.getByText('Cancelled · 1 of 2 conditions complete')).toBeVisible();
  await page.getByRole('button', { name: 'Verify saved measurements' }).click();
  await expect(page.getByText('Full measurement match.', { exact: true })).toBeVisible();
  await expect(page.getByText(/1 of 1 saved conditions checked. 1 planned conditions have no saved evidence/)).toBeVisible();
  expect((await save('Export recomputed evidence', 'recomputed-prefix.json')).runs).toHaveLength(1);
  expect(await save('Export study JSON', 'original-cancelled.json')).toEqual(partial);
  expect(errors).toEqual([]);
});
