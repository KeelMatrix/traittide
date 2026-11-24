import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { verifyChallenge, type ChallengeEvidence } from '../src/challenges/Challenge';
import { createScenario } from '../src/challenges/scenarios';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

function watch(page: Page, errors: string[]) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('dialog', dialog => dialog.accept());
}

async function start(page: Page) {
  await page.goto('./');
  await button(page, 'Try a challenge').click();
  const meadow = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Meadow refuge', exact: true }) });
  await meadow.getByRole('button', { name: 'Start challenge' }).click();
  await expect(page.getByTestId('rescue-elapsed')).toHaveText('0');
}

async function exportAttempt(page: Page) {
  const downloading = page.waitForEvent('download');
  await button(page, 'Export attempt').click();
  const file = await downloading;
  const evidence: ChallengeEvidence = JSON.parse(await readFile((await file.path())!, 'utf8'));
  expect(verifyChallenge(evidence).matched).toBe(true);
  return evidence;
}

// Read the committed transaction independently of any in-memory component state.
async function storedAttempt(page: Page) {
  return page.evaluate(() => new Promise<{ id: string; revision: number; json: string }>((resolve,reject) => {
    const open = indexedDB.open('traittide-rescue-v1', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('records','readonly');
      const get = tx.objectStore('records').getAll();
      tx.onabort = () => { db.close(); reject(tx.error); };
      tx.oncomplete = () => {
        db.close();
        if (get.result.length !== 1) reject(new Error('Expected exactly one saved attempt.'));
        else resolve(get.result[0]);
      };
    };
  }));
}

test('a rescue shelf quota abort preserves the committed attempt and the new state stays exportable', async ({ page }) => {
  const errors: string[] = [];
  watch(page,errors);
  await start(page);
  await button(page,'Save attempt').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  const first = await storedAttempt(page);
  expect(first.revision).toBe(1);

  await button(page,'Step').click();
  await expect(page.getByTestId('rescue-elapsed')).toHaveText('1');
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value,key) {
      const request = put.call(this,value,key);
      if (this.transaction.db.name === 'traittide-rescue-v1' && this.name === 'records') {
        const tx = this.transaction;
        request.addEventListener('success', () => {
          Object.defineProperty(tx,'error',{value:new DOMException('Injected quota fault','QuotaExceededError')});
          tx.abort();
        });
        IDBObjectStore.prototype.put = put;
      }
      return request;
    };
  });
  await button(page,'Save attempt').click();
  await expect(page.getByRole('alert')).toContainText(/quota exceeded.*export/i);
  await expect(page.getByText('Unsaved attempt', { exact: true })).toBeVisible();
  expect(await storedAttempt(page)).toEqual(first);
  const retained = await exportAttempt(page);
  expect(retained.progress.elapsed).toBe(1);
  expect(JSON.parse(first.json).progress.elapsed).toBe(0);
  await button(page,'Save attempt').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  const retry = await storedAttempt(page);
  expect(retry.revision).toBe(2);
  expect(JSON.parse(retry.json)).toEqual(retained);
  expect(errors).toEqual([]);
});

test('a stale rescue tab cannot replace the other tab’s checkpoint or debit', async ({ page, context }) => {
  const errors: string[] = [];
  watch(page,errors);
  await start(page);
  await button(page,'Save attempt').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  const stale = await context.newPage();
  watch(stale,errors);
  await stale.goto('./');
  await button(stale,'Try a challenge').click();
  await button(stale,'Challenge shelf').click();
  await button(stale,'Continue attempt').click();
  await expect(stale.getByTestId('rescue-elapsed')).toHaveText('0');

  await button(page,'Step').click();
  await expect(page.getByTestId('rescue-elapsed')).toHaveText('1');
  await button(page,'Save attempt').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  const latest = await storedAttempt(page);
  expect(latest.revision).toBe(2);
  await stale.getByLabel('Column',{exact:true}).fill('3');
  await stale.getByLabel('Row',{exact:true}).fill('7');
  await button(stale,'Apply to cell').click();
  await expect(stale.getByTestId('rescue-budget')).toContainText('2 / 4');
  await button(stale,'Save attempt').click();
  await expect(stale.getByRole('alert')).toContainText(/changed in another tab/i);
  await expect(stale.getByText('Unsaved attempt',{exact:true})).toBeVisible();
  const conflict = await exportAttempt(stale);
  expect(conflict.progress).toMatchObject({elapsed:0,spent:2,status:'active'});
  expect((await storedAttempt(stale))).toEqual(latest);
  const committed: ChallengeEvidence = JSON.parse(latest.json);
  expect(committed.attemptId).toBe(conflict.attemptId);
  expect(committed.progress).toMatchObject({elapsed:1,spent:0,status:'active'});
  expect(errors).toEqual([]);
});

test('unavailable rescue storage leaves a playable unsaved attempt and verified export', async ({ page }) => {
  const errors: string[] = [];
  watch(page,errors);
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function(name, version) {
      if (name === 'traittide-rescue-v1') throw new DOMException('Injected unavailable storage','SecurityError');
      return open.call(this,name,version);
    };
  });
  await start(page);
  await button(page,'Step').click();
  await expect(page.getByTestId('rescue-elapsed')).toHaveText('1');
  await button(page,'Save attempt').click();
  await expect(page.getByRole('alert')).toContainText(/storage unavailable.*export/i);
  await expect(page.getByText('Unsaved attempt',{exact:true})).toBeVisible();
  await expect(page.getByText('Saved in this browser',{exact:true})).toHaveCount(0);
  expect((await exportAttempt(page)).progress).toMatchObject({status:'active',elapsed:1});
  expect(errors).toEqual([]);
});

test('a full rescue shelf keeps all twelve entries until an explicit deletion frees a slot', async ({ page, context }) => {
  const errors: string[] = [];
  watch(page, errors);
  await page.goto('./');
  await button(page, 'Try a challenge').click();
  await button(page, 'Challenge shelf').click();
  await expect(page.getByText('No saved challenges or attempts yet.')).toBeVisible();
  // Seed the boundary with small, valid frozen files. The thirteenth write,
  // explicit deletion and retry all use the production shelf controls.
  const records = Array.from({ length: 12 }, (_, seed) => {
    const definition = createScenario('meadow-refuge', seed);
    const json = JSON.stringify(definition);
    return { id: 'definition/' + definition.id, revision: 1, bytes: Buffer.byteLength(json), json };
  });
  await page.evaluate(rows => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('traittide-rescue-v1', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('records', 'readwrite');
      const store = tx.objectStore('records');
      for (const row of rows) store.add(row);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), records);
  const meadow = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Meadow refuge', exact: true }) });
  await meadow.getByRole('button', { name: 'Start challenge' }).click();
  await button(page, 'Save attempt').click();
  await expect(page.getByRole('alert')).toContainText('Shelf limit reached');
  await expect(page.getByText('Unsaved attempt', { exact: true })).toBeVisible();
  expect((await exportAttempt(page)).progress.status).toBe('active');

  const manager = await context.newPage();
  watch(manager, errors);
  await manager.goto('./');
  await button(manager, 'Try a challenge').click();
  await button(manager, 'Challenge shelf').click();
  const shelf = manager.getByRole('region', { name: 'Challenge shelf' });
  await expect(shelf.getByRole('article')).toHaveCount(12);
  for (let seed = 0; seed < 12; seed++) {
    await expect(shelf.getByRole('heading', { name: 'Meadow refuge · seed ' + seed, exact: true })).toBeVisible();
  }
  await button(manager, 'Delete Meadow refuge · seed 0').click();
  await expect(shelf.getByRole('article')).toHaveCount(11);
  await button(page, 'Save attempt').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  await button(manager, 'Refresh shelf').click();
  await expect(shelf.getByRole('article')).toHaveCount(12);
  await expect(shelf.getByRole('button', { name: 'Continue attempt' })).toHaveCount(1);
  await expect(shelf.getByRole('heading', { name: 'Meadow refuge · seed 0', exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
