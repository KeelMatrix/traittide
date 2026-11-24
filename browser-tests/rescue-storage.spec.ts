import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createChallenge, verifyChallenge, type ChallengeEvidence } from '../src/challenges/Challenge';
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

async function plant(page:Page) {
  await button(page,'Plant food').click();
  await page.getByText('Choose a cell by number',{exact:true}).click();
  await button(page,'Apply to cell').click();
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
  await plant(stale);
  await expect(stale.getByText('Unsaved attempt',{exact:true})).toBeVisible();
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

test('a full rescue shelf recovers in one tab and reopens the same paid attempt', async ({ page, context }) => {
  const errors: string[] = [];
  watch(page, errors);
  await page.goto('./');
  await button(page, 'Try a challenge').click();
  await button(page, 'Challenge shelf').click();
  await expect(page.getByText('No saved challenges or attempts yet.')).toBeVisible();
  // Seed the boundary with small, valid frozen files. The thirteenth write,
  // explicit deletion and retry all use the production shelf controls.
  const base=createScenario('meadow-refuge');
  const records = Array.from({ length: 12 }, (_, i) => {
    const definition = createChallenge(base.start,{title:'Field plot '+i,description:base.description,
      duration:base.duration,completion:base.completion,requiredPhase:base.requiredPhase,objectives:base.objectives,costs:base.costs,budget:base.budget+i});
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
  await plant(page);
  await button(page,'Step').click();
  const before=await exportAttempt(page);
  expect(before.commands).toHaveLength(1);
  expect(before.progress).toMatchObject({status:'active',elapsed:1,spent:base.costs.plant});
  const activeWorker=page.workers().find(w=>w.url().includes('ChallengeWorker'));
  expect(activeWorker).toBeDefined();
  await button(page, 'Save attempt').click();
  await expect(page.getByRole('alert')).toContainText('Shelf limit reached');
  await expect(page.getByText('Unsaved attempt', { exact: true })).toBeVisible();
  await expect(button(page,'Manage saved records')).toBeFocused();
  await button(page,'Manage saved records').press('Enter');
  const manager=page.getByRole('dialog',{name:'Manage saved records'});
  const shelf = manager.getByRole('region', { name: 'Saved records' });
  await expect(shelf.getByRole('article')).toHaveCount(12);
  const selected=shelf.getByRole('article',{name:'Field plot 0',exact:true});
  await selected.getByRole('button',{name:'Inspect record'}).click();
  await expect(manager.getByRole('region',{name:'Field plot 0'})).toContainText('Starting world');
  const download=page.waitForEvent('download');
  await selected.getByRole('button',{name:'Export Field plot 0'}).click();
  const old=await download;
  expect(JSON.parse(await readFile((await old.path())!,'utf8'))).toEqual(JSON.parse(records[0].json));
  await selected.getByRole('button',{name:'Delete Field plot 0'}).click();
  await expect(shelf.getByRole('article')).toHaveCount(11);
  await expect(manager.getByRole('button',{name:'Retry saving this attempt'})).toBeFocused();
  expect(context.pages()).toHaveLength(1);
  expect(page.workers()).toContain(activeWorker);
  await manager.getByRole('button',{name:'Retry saving this attempt'}).click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  expect(page.workers()).toContain(activeWorker);
  expect(await exportAttempt(page)).toEqual(before);
  await page.reload();
  await button(page,'Try a challenge').click();
  await button(page,'Challenge shelf').click();
  const savedShelf=page.getByRole('region',{name:'Challenge shelf'});
  await expect(savedShelf.getByRole('article')).toHaveCount(12);
  await expect(savedShelf.getByRole('heading',{name:'Field plot 0',exact:true})).toHaveCount(0);
  await savedShelf.getByRole('button',{name:'Continue attempt'}).click();
  expect(await exportAttempt(page)).toEqual(before);
  expect(errors).toEqual([]);
});
