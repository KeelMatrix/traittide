import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createScenario } from '../src/challenges/scenarios';
import { ChallengeSession, type ChallengeEvidence, type ChallengeDefinition } from '../src/challenges/Challenge';
import type { PersonalWorld } from '../src/experiments/personalWorld';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function enter(page: Page) {
  await page.goto('./');
  await button(page, 'Try a challenge').press('Enter');
}
async function startMeadow(page: Page) {
  await page.getByRole('article').filter({has:page.getByRole('heading',{name:'Meadow refuge', exact:true})}).getByRole('button',{name:'Start challenge',exact:true}).click();
  await expect(page.getByRole('heading',{level:1,name:'Meadow refuge'})).toBeVisible();
}
async function download<T>(page: Page, info: TestInfo, action: string, name: string) {
  const waiting = page.waitForEvent('download');
  await button(page, action).click();
  const path = info.outputPath(name);
  await (await waiting).saveAs(path);
  return { path, value: JSON.parse(readFileSync(path,'utf8')) as T };
}
function diagnostics(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  return errors;
}
async function completeNow(page: Page) {
  await page.getByText('Advance or abandon attempt', {exact:true}).click();
  await button(page,'Advance to deadline').click();
}
test('intro rescue retains failure, resumes a paid intervention and verifies a portable success', async ({ page }, info) => {
  const errors = diagnostics(page);
  await enter(page); await startMeadow(page);
  await page.screenshot({path: info.outputPath('rescue-desktop.png')});
  await expect(button(page,'Lab')).toBeDisabled();
  for (const key of ['r','n','.']) await page.keyboard.press(key);
  await expect(page.getByTestId('rescue-elapsed')).toHaveText('0');
  await completeNow(page);
  await expect(page.getByRole('heading',{name:'Deadline reached'})).toBeFocused();
  const debrief = page.getByRole('region',{name:'Deadline reached'});
  await expect(debrief).toContainText('Unmet · 4 living · minimum 5');
  await expect(debrief).toContainText('Held 0 s · required 3 s');
  await expect(debrief).toContainText('0 credits spent · 4 left');
  const failed = await download<ChallengeEvidence>(page,info,'Export result','failed.json');
  expect(failed.value.progress.status).toBe('failed');
  expect(failed.value.progress.measurements.population).toBe(4);
  await button(page,'Retry').press('Enter');
  await button(page,'Plant food').click();
  await page.getByText('Choose a cell by number',{exact:true}).click();
  await page.getByLabel('Column',{exact:true}).fill('2');
  await page.getByLabel('Row',{exact:true}).fill('11');
  await button(page,'Apply to cell').press('Enter');
  await button(page,'Step').click();
  await button(page,'Save attempt').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  const unfinished = await download<ChallengeEvidence>(page,info,'Export attempt','attempt.json');
  expect(unfinished.value.progress).toMatchObject({status:'active',elapsed:1,spent:2,remaining:2});
  await page.reload();
  const resume = page.getByRole('region',{name:'Continue where you left off'}).getByRole('button',{name:/Meadow refuge/});
  await expect(resume).toBeInViewport();
  await resume.press('Enter');
  await expect(page.getByTestId('rescue-elapsed')).toHaveText('1');
  await page.setViewportSize({width:390,height:844});
  await expect(page.getByRole('heading',{name:'Meadow refuge',level:1})).toBeVisible();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:info.outputPath('rescue-narrow.png'),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByLabel('Playback speed').selectOption('5');
  await button(page,'Run').press('Enter');
  await expect(page.getByRole('heading',{name:'Rescue succeeded'})).toBeFocused();
  const won = await download<ChallengeEvidence>(page,info,'Export result','rescue-result.json');
  expect(won.value.attemptId).toBe(unfinished.value.attemptId);
  expect(won.value.attemptId).not.toBe(failed.value.attemptId);
  expect(won.value.progress).toMatchObject({status:'succeeded',elapsed:100,spent:2});
  const verified = JSON.parse(execFileSync(process.execPath,['--import','tsx','scripts/challenge.ts','verify','--input',won.path],{encoding:'utf8',maxBuffer:16*1024*1024}));
  expect(verified.matched).toBe(true);
  expect(verified.recomputed).toEqual(won.value);
  await button(page,'Challenge shelf').click();
  const imported = page.getByLabel('Import challenge file');
  await imported.setInputFiles(won.path);
  await button(page,'Check saved result').click();
  await expect(page.getByText('Saved result matches the new check.')).toBeVisible();
  await page.getByLabel('Comparison attempt').selectOption('attempt/'+failed.value.attemptId);
  await button(page,'Compare').click();
  await expect(page.getByText(/same starting world and rules/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('challenge creation preserves the edited source world, its personal journal and its saved revision',async ({page},info) => {
  const errors = diagnostics(page);
  await page.goto('./');
  await button(page,'Start this world').click();
  await button(page,'Edit habitat').click();
  await page.getByLabel('Habitat tool').selectOption('sanctuary');
  await page.getByRole('application',{name:'Habitat editing map'}).press('Enter');
  await expect(page.locator('.lw-edit-feedback')).toContainText('applied');
  await button(page,'Done editing').click();
  await button(page,'Inspect a creature').click();
  await page.getByLabel('Creature name').fill('Private Field Name');
  await button(page,'Bookmark creature').click();
  await page.getByLabel('World name',{exact:true}).fill('Private Garden');
  await button(page,'Save world').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  const before = await download<PersonalWorld>(page,info,'Export world','source.json');
  const stored = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve,reject)=>{ const q=indexedDB.open('traittide-personal-worlds-v1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error); });
    try {return await new Promise((resolve,reject)=>{const q=db.transaction('worlds').objectStore('worlds').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
    finally {db.close();}
  });
  const row = await stored();
  await button(page,'Create challenge from this world').click();
  await page.getByLabel('Challenge title').fill('Replant the bank');
  await page.getByText('Exact timing',{exact:true}).click();
  await page.getByLabel('Duration in ticks').fill('4');
  const definition = await download<ChallengeDefinition>(page,info,'Export challenge','authored.json');
  expect(definition.value.start).toEqual(before.value.checkpoint);
  expect(JSON.stringify(definition.value)).not.toMatch(/Private Garden|Private Field Name/);
  await button(page,'Save challenge').click();
  await button(page,'Test challenge').click();
  await button(page,'Plant food').click();
  await page.getByText('Choose a cell by number',{exact:true}).click();
  await button(page,'Find a suitable cell').click();
  await button(page,'Apply to cell').click();
  await completeNow(page);
  await expect(page.getByRole('heading',{name:'Rescue succeeded'})).toBeVisible();
  const tested = await download<ChallengeEvidence>(page,info,'Export result','authored-result.json');
  expect(tested.value.checkpoint.food).toHaveLength(before.value.checkpoint.food.length+1);
  await button(page,'Return to Living Worlds').click();
  await expect(button(page,'Create challenge from this world')).toBeFocused();
  await expect(button(page,'Resume simulation')).toBeVisible();
  expect((await download<PersonalWorld>(page,info,'Export world','returned.json')).value).toEqual(before.value);
  expect(await stored()).toEqual(row);
  expect(errors).toEqual([]);
});

test('a later import owns the shelf review, and different frozen starts cannot be compared',async ({page}) => {
  const errors=diagnostics(page);
  await page.addInitScript(()=>{
    const read=File.prototype.text;
    File.prototype.text=async function() {
      if(this.name==='slow.json') await new Promise<void>(resolve=>{ (window as unknown as {release:()=>void}).release=resolve; });
      return read.call(this);
    };
  });
  await enter(page);
  await button(page,'Challenge shelf').click();
  const file = page.getByLabel('Import challenge file');
  const data=(name:string,value:unknown)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
  await file.setInputFiles(data('slow.json',{format:'obsolete'}));
  const a=new ChallengeSession(createScenario('meadow-refuge'),'comparison-a');
  const b=new ChallengeSession(createScenario('meadow-refuge',17),'comparison-b');
  a.abandon(); b.abandon();
  await file.setInputFiles(data('first.json',a.evidence()));
  await page.evaluate(()=>(window as unknown as {release:()=>void}).release());
  await button(page,'Check saved result').click();
  await expect(page.getByText('Saved result matches the new check.')).toBeVisible();
  await button(page,'Save to this browser').click();
  await button(page,'Close review').click();
  await file.setInputFiles(data('different.json',b.evidence()));
  await button(page,'Check saved result').click();
  await page.getByLabel('Comparison attempt').selectOption('attempt/comparison-a');
  await button(page,'Compare').click();
  await expect(page.getByRole('alert')).toContainText(/different|incompatible|same frozen/i);
  expect(errors).toEqual([]);
});
