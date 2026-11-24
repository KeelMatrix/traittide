import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parsePersonalWorld } from '../src/experiments/personalWorld';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function checkpoint(page: Page, info: TestInfo, filename: string) {
  const waiting = page.waitForEvent('download');
  await button(page, 'Export world').click();
  const path = info.outputPath(filename);
  await (await waiting).saveAs(path);
  const file = parsePersonalWorld(readFileSync(path, 'utf8'));
  return { cp: file.checkpoint, file, path };
}
async function library(page: Page) {
  const details = page.locator('details.lw-library');
  if (await details.getAttribute('open') === null) await details.locator(':scope > summary').click();
}
async function cell(page: Page, col: number, row: number) {
  const map = page.getByRole('application', { name: 'Habitat editing map' });
  await map.focus();
  const coordinates = (await page.getByLabel('Local observation').locator('strong').innerText()).match(/\d+/g)!.map(Number);
  for (let i = coordinates[0]; i !== col + 1; i += Math.sign(col + 1 - i)) await map.press(i > col + 1 ? 'ArrowLeft' : 'ArrowRight');
  for (let i = coordinates[1]; i !== row + 1; i += Math.sign(row + 1 - i)) await map.press(i > row + 1 ? 'ArrowUp' : 'ArrowDown');
  await expect(page.getByLabel('Local observation')).toContainText(`Cell ${col + 1}, ${row + 1}`);
  await map.press('Enter');
}

test('a named habitat continues after reload and its independent copies travel through the CLI', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', dialog => dialog.accept());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.getByText('Advanced seed', { exact: true }).click();
  await page.getByLabel('World seed').fill('24');
  await button(page, 'Preview seed').click();
  await button(page, 'Start this world').click();
  await button(page, 'Edit habitat').click();
  const start = (await checkpoint(page, info, 'start.json')).cp;
  const t = start.terrain!, cw = t.width / t.cols, ch = t.height / t.rows;
  const vacant = (col: number, row: number) => {
    const x = (col + .5) * cw, y = (row + .5) * ch;
    return [...start.agents, ...start.food].every(p => Math.abs(p.x - x) > cw / 2 + 6 || Math.abs(p.y - y) > ch / 2 + 6)
      && start.obstacles.every(p => Math.hypot(p.x - x, p.y - y) > p.radius + 24);
  };
  const cells = t.cells.map((_, i) => i).sort((a, b) => {
    const distance = (i: number) => Math.abs(i % t.cols - t.cols / 2) + Math.abs(Math.floor(i / t.cols) - t.rows / 2);
    return distance(a) - distance(b);
  });
  const i = cells.find(i => i % t.cols < t.cols - 1 && vacant(i % t.cols, Math.floor(i / t.cols)) && vacant(i % t.cols + 1, Math.floor(i / t.cols)))!;
  expect(i).toBeDefined();
  const x = i % t.cols, y = Math.floor(i / t.cols);
  const tool = page.getByLabel('Habitat tool');
  await tool.selectOption('water');
  await cell(page, x, y);
  await expect(page.getByLabel('Local observation')).toContainText('Deep water · blocked');
  await cell(page, x + 1, y);
  await expect(page.locator('.lw-edit-feedback')).toContainText('Deep water applied');
  await tool.selectOption('plant');
  await cell(page, x + 1, y);
  await expect(page.getByRole('alert')).toContainText('traversable');
  await tool.selectOption('crossing');
  await cell(page, x + 1, y);
  await expect(page.getByLabel('Local observation')).toContainText('Shallow crossing · slow');
  await tool.selectOption('plant');
  await cell(page, x + 1, y);
  await expect(page.locator('.lw-edit-feedback')).toContainText('Plant food applied');
  await tool.selectOption('introduce');
  await page.getByLabel('Creature species').selectOption('forager');
  await cell(page, x + 1, y);
  await expect(page.locator('.lw-edit-feedback')).toContainText('Introduce creature applied');
  await button(page, 'Undo edit').click();
  await button(page, 'Redo edit').click();
  await expect(page.locator('.lw-edit-feedback')).toContainText('Edit restored');
  await button(page, 'Resume simulation').click();
  await expect.poll(async () => Number(await page.getByTestId('tick').innerText())).toBeGreaterThan(start.tick);
  await button(page, 'Pause simulation').click();
  await expect(button(page, 'Resume simulation')).toBeVisible();
  await page.getByLabel('World name', { exact: true }).fill('Heron Pond');
  await button(page, 'Save world').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  const saved = await checkpoint(page, info, 'pond.json');
  expect(saved.cp.terrain!.cells.slice(i, i + 2)).toEqual(['water', 'shallow']);
  expect(saved.cp.food.length).toBe(start.food.length + 1);
  const replayDownload = page.waitForEvent('download');
  await button(page, 'Export result').click();
  const resultPath = info.outputPath('edited-result.json');
  await (await replayDownload).saveAs(resultPath);
  const result = JSON.parse(readFileSync(resultPath, 'utf8'));
  const replay = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', 'scripts/headless.ts', '--input', resultPath], { encoding: 'utf8' }));
  expect({ ...replay, createdAt: result.createdAt }).toEqual(result);
  await page.reload();
  await library(page);
  await page.getByRole('region', { name: 'Heron Pond', exact: true }).getByRole('button', { name: 'Continue' }).click();
  await expect(button(page, 'Resume simulation')).toBeVisible();
  expect((await checkpoint(page, info, 'restored.json')).cp).toEqual(saved.cp);
  await button(page, 'Single step').click();
  await expect(page.getByTestId('tick')).toHaveText(String(saved.cp.tick + 1));
  const cliPath = info.outputPath('cli-continued.json');
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/headless.ts', '--checkpoint', saved.path, '--ticks', '1', '--output', cliPath]);
  expect((await checkpoint(page, info, 'browser-continued.json')).file).toEqual(parsePersonalWorld(readFileSync(cliPath, 'utf8')));
  await library(page);
  const original = page.getByRole('region', { name: 'Heron Pond', exact: true });
  await original.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Heron Pond copy' })).toBeVisible();
  await button(page, 'Edit habitat').click();
  await tool.selectOption('sanctuary');
  await cell(page, x, y);
  await expect(page.getByLabel('Local observation')).toContainText('Sanctuary');
  await page.getByRole('application').press('Escape');
  await button(page, 'Save world').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  const copy = await checkpoint(page, info, 'pond-copy.json');
  expect(copy.cp.terrain!.sanctuary).toContain(i);
  await library(page);
  await original.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Heron Pond', exact: true })).toBeVisible();
  expect((await checkpoint(page, info, 'original-again.json')).cp).toEqual(saved.cp);
  await library(page);
  await page.getByLabel('Import world checkpoint').setInputFiles(copy.path);
  await expect(page.getByRole('heading', { level: 1, name: 'Heron Pond copy', exact: true })).toBeVisible();
  expect((await checkpoint(page, info, 'imported.json')).cp).toEqual(copy.cp);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});


test('fresh worlds supersede unfinished saves and file imports', async ({ page }, info) => {
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage, read = File.prototype.text;
    const hook = window as unknown as { holdCapture: boolean; releaseCapture?: () => void; releaseFile?: () => void };
    Worker.prototype.postMessage = function (command) {
      if (hook.holdCapture && command?.type === 'checkpoint') {
        hook.holdCapture = false;
        hook.releaseCapture = () => post.call(this, command);
      } else post.call(this, command);
    };
    File.prototype.text = async function () {
      if (this.name === 'delayed.json') await new Promise<void>(resolve => { hook.releaseFile = resolve; });
      return read.call(this);
    };
  });
  page.on('dialog', dialog => dialog.accept());
  await page.goto('./');
  await button(page, 'Start this world').click();
  await button(page, 'Pause simulation').click();
  const original = await checkpoint(page, info, 'prior.json');
  await page.getByLabel('World name', { exact: true }).fill('Late save');
  await page.evaluate(() => { (window as unknown as { holdCapture: boolean }).holdCapture = true; });
  await button(page, 'Save world').click();
  await expect(button(page, 'Saving…')).toBeVisible();
  await button(page, 'Choose another world').click();
  await button(page, 'Drylands').click();
  await button(page, 'Start this world').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Drylands' })).toBeVisible();
  await page.evaluate(() => (window as unknown as { releaseCapture(): void }).releaseCapture());
  await expect(page.getByText('Saved in this browser', { exact: true })).toHaveCount(0);
  await library(page);
  await expect(page.getByRole('region', { name: 'Late save' })).toHaveCount(0);
  await page.getByLabel('Import world checkpoint').setInputFiles({ name: 'delayed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(original.file)) });
  await expect.poll(() => page.evaluate(() => 'releaseFile' in window)).toBe(true);
  await button(page, 'Choose another world').click();
  await button(page, 'Wetlands').click();
  await button(page, 'Start this world').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Wetlands' })).toBeVisible();
  await page.evaluate(async () => {
    (window as unknown as { releaseFile(): void }).releaseFile();
    await new Promise(resolve => setTimeout(resolve, 50));
  });
  await expect(page.getByRole('heading', { level: 1, name: 'Wetlands' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
