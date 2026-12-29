import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { parsePersonalWorld } from '../src/experiments/personalWorld';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function showLibrary(page: Page) {
  const library = page.locator('details.lw-library');
  if (await library.getAttribute('open') === null) await library.locator(':scope > summary').click();
  await expect(library).toHaveAttribute('open', '');
}
async function startPaused(page: Page, name: string) {
  await page.goto('./');
  await button(page, 'Start this world').click();
  await button(page, 'Pause simulation').click();
  await expect(button(page, 'Resume simulation')).toBeVisible();
  await page.getByLabel('World name', { exact: true }).fill(name);
}
async function downloadActive(page: Page) {
  const pending = page.waitForEvent('download');
  await button(page, 'Export world').click();
  const file = await pending;
  return parsePersonalWorld(await readFile((await file.path())!, 'utf8')).checkpoint;
}

test('failed Lab dispatch keeps the last captured personal world exportable', async ({ page }) => {
  await startPaused(page, 'Captured meadow');
  const tick = Number(await page.getByTestId('tick').innerText());
  await button(page, 'Save world').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  await button(page, 'Lab').click();
  await page.getByRole('button', { name: /^Experiments/ }).click();
  await page.evaluate(() => {
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(data, ...args) {
      if (data.type === 'batch') throw new DOMException('Unable to send', 'DataCloneError');
      Reflect.apply(original, this, [data, ...args]);
    };
  });
  page.once('dialog', dialog => dialog.accept());
  await button(page, 'Restart & run').click();
  await expect(page.getByRole('alert')).toContainText('Unable to send command');
  const recovery = button(page, 'Export last captured world');
  await expect(recovery).toBeVisible();
  const pending = page.waitForEvent('download');
  await recovery.click();
  const file = await pending;
  const saved = parsePersonalWorld(await readFile((await file.path())!, 'utf8'));
  expect(saved.name).toBe('Captured meadow');
  expect(saved.checkpoint.tick).toBe(tick);
});

test('world storage unavailable keeps the active world unsaved and exportable', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', {
    get() { throw new DOMException('Blocked in this test context', 'SecurityError'); },
  }));
  await startPaused(page, 'Window garden');
  const tick = Number(await page.getByTestId('tick').innerText());
  await button(page, 'Save world').click();
  await expect(page.getByRole('alert')).toContainText(/storage unavailable.*export/i);
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await expect(page.getByText('Saved in this browser', { exact: true })).toHaveCount(0);
  expect((await downloadActive(page)).tick).toBe(tick);
  expect(errors).toEqual([]);
});

test('world storage quota abort after a successful put rolls back and can be retried', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await startPaused(page, 'Quota garden');
  await page.evaluate(() => {
    // Delay the fault until the real request succeeds, then abort its actual transaction.
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      const request = original.call(this, value, key);
      if (this.name === 'worlds') {
        const tx = this.transaction;
        request.addEventListener('success', () => {
          Object.defineProperty(tx, 'error', { value: new DOMException('Storage budget exceeded', 'QuotaExceededError') });
          tx.abort();
        });
        IDBObjectStore.prototype.put = original;
      }
      return request;
    };
  });
  await button(page, 'Save world').click();
  await expect(page.getByRole('alert')).toContainText(/quota exceeded.*export/i);
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await showLibrary(page);
  await expect(page.getByText(/No saved worlds yet/)).toBeVisible();
  const captured = await downloadActive(page);
  expect(captured.tick).toBe(Number(await page.getByTestId('tick').innerText()));
  await button(page, 'Save world').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Quota garden' })).toContainText(`Saved tick ${captured.tick}`);
  expect(errors).toEqual([]);
});

async function holdSaveCompletion(page: Page) {
  await page.evaluate(() => {
    // Let IndexedDB commit, but deliver completion to the app after navigation.
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (this.name === 'worlds') {
        IDBObjectStore.prototype.put = original;
        const tx = this.transaction, complete = tx.oncomplete!;
        tx.oncomplete = event => {
          Object.assign(window, { finishSave: () => complete.call(tx, event) });
        };
      }
      return original.call(this, value, key);
    };
  });
  await button(page, 'Save world').click();
  await page.waitForFunction(() => 'finishSave' in window);
  return () => page.evaluate(() => (window as unknown as { finishSave(): void }).finishSave());
}

test('world storage retains the committed revision across a trip to Lab during save', async ({ page }) => {
  await startPaused(page, 'Shared worker');
  const finishSave = await holdSaveCompletion(page);
  await button(page, 'Lab').click();
  await finishSave();
  await button(page, 'Living Worlds').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  await button(page, 'Single step').click();
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await button(page, 'Save world').click();
  await showLibrary(page);
  const card = page.getByRole('region', { name: 'Shared worker' });
  await card.getByText('Save details', { exact: true }).click();
  await expect(card).toContainText('revision 2');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('world storage updates only the library after a restart during save', async ({ page }) => {
  await startPaused(page, 'Previous habitat');
  const finishSave = await holdSaveCompletion(page);
  await button(page, 'Lab').click();
  page.once('dialog', dialog => dialog.accept());
  await button(page, 'Restart experiment').click();
  await button(page, 'Living Worlds').click();
  await expect(page.getByLabel('World name', { exact: true })).not.toHaveValue('Previous habitat');
  await finishSave();
  await showLibrary(page);
  await expect(page.getByRole('region', { name: 'Previous habitat' })).toBeVisible();
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await expect(page.getByLabel('World name', { exact: true })).not.toHaveValue('Previous habitat');
});

test('world storage conflict between two tabs preserves the newest save and permits explicit recovery', async ({ page, context }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await startPaused(page, 'Shared marsh');
  await button(page, 'Save world').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  const stale = await context.newPage();
  stale.on('pageerror', error => errors.push(error.message));
  await stale.goto('./'); await showLibrary(stale);
  await stale.getByRole('region', { name: 'Shared marsh' }).getByRole('button', { name: 'Continue' }).click();
  await expect(button(stale, 'Resume simulation')).toBeVisible();
  const initial = Number(await stale.getByTestId('tick').innerText());
  await button(page, 'Single step').click();
  await expect(page.getByTestId('tick')).toHaveText(String(initial + 1));
  await button(page, 'Save world').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  await showLibrary(page);
  const committed = page.getByRole('region', { name: 'Shared marsh' });
  await committed.getByText('Save details', { exact: true }).click();
  await expect(committed).toContainText('revision 2');
  await button(stale, 'Save world').click();
  await expect(stale.getByRole('alert')).toContainText(/changed in another tab/i);
  await expect(stale.getByText('Unsaved changes', { exact: true })).toBeVisible();
  expect((await downloadActive(stale)).tick).toBe(initial);
  await showLibrary(stale);
  const region = stale.getByRole('region', { name: 'Shared marsh' });
  await expect(region).toContainText(`Saved tick ${initial + 1}`);
  stale.once('dialog', dialog => dialog.accept());
  await region.getByRole('button', { name: 'Continue' }).click();
  await expect(stale.getByTestId('tick')).toHaveText(String(initial + 1));
  await expect(stale.getByText('Saved in this browser', { exact: true })).toBeVisible();
  await showLibrary(stale);
  await region.getByRole('button', { name: 'Rename' }).click();
  await region.getByLabel('New world name').fill('Quiet marsh');
  await region.getByRole('button', { name: 'Save name' }).click();
  const renamed = stale.getByRole('region', { name: 'Quiet marsh' });
  await expect(renamed).toContainText(`Saved tick ${initial + 1}`);
  stale.once('dialog', dialog => dialog.dismiss());
  await renamed.getByRole('button', { name: 'Delete' }).click();
  await expect(renamed).toBeVisible();
  stale.once('dialog', dialog => dialog.accept());
  await renamed.getByRole('button', { name: 'Delete' }).click();
  await expect(renamed).toHaveCount(0);
  await expect(stale.getByText('Unsaved changes', { exact: true })).toBeVisible();
  expect((await downloadActive(stale)).tick).toBe(initial + 1);
  expect(errors).toEqual([]);
});

test('world storage preserves a damaged record and keeps its active in-memory world exportable', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await startPaused(page, 'Damaged entry');
  await button(page, 'Save world').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  const tick = Number(await page.getByTestId('tick').innerText());
  const corrupt = 'a deliberately unreadable checkpoint';
  const access = async (replacement: string | null) => page.evaluate(async value => {
    return new Promise<string>((resolve, reject) => {
      const request = indexedDB.open('traittide-personal-worlds-v1', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('worlds', value === null ? 'readonly' : 'readwrite');
        const store = tx.objectStore('worlds'), rows = store.getAll();
        let stored: string;
        rows.onsuccess = () => {
          const row = rows.result[0];
          if (value !== null) store.put({ ...row, json: value });
          stored = value ?? row.json;
        };
        tx.oncomplete = () => { db.close(); resolve(stored); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }, replacement);
  await access(corrupt);
  await button(page, 'Save world').click();
  await expect(page.getByRole('alert')).toContainText(/not valid JSON|damaged/i);
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await showLibrary(page);
  const card = page.getByRole('region', { name: 'Damaged entry' });
  await expect(card).toContainText('Unreadable');
  await expect(card.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  expect(await access(null)).toBe(corrupt);
  expect((await downloadActive(page)).tick).toBe(tick);
  expect(errors).toEqual([]);
});
