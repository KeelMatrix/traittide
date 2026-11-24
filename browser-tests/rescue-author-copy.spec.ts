import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ChallengeSession, comparableChallenges, verifyChallenge, type ChallengeDefinition, type ChallengeEvidence } from '../src/challenges/Challenge';
import { createScenario } from '../src/challenges/scenarios';

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
async function shelf(page:Page) {
  await button(page,'Try a challenge').click();
  await button(page,'Challenge shelf').click();
}
async function records(page:Page) {
  return page.evaluate(()=>new Promise<Array<{id:string;revision:number;json:string}>>((resolve,reject)=>{
    const request=indexedDB.open('traittide-rescue-v1',1);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('records'),query=tx.objectStore('records').getAll();
      tx.oncomplete=()=>{db.close();resolve(query.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }));
}
test('edit a saved challenge as a separate copy after reopening and preserve its previous result',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto('./');await shelf(page);
  const original=createScenario('lean-season'), measured=new ChallengeSession(original,'original-field-result');
  measured.step(5);measured.abandon();
  const previousResult=measured.evidence();
  const upload=(name:string,file:unknown)=>page.getByLabel('Import challenge file').setInputFiles({
    name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file)),
  });
  await upload('challenge.json',original);
  await button(page,'Save challenge').click();
  await expect(page.getByRole('status')).toContainText('Saved in this browser');
  await button(page,'Close review').click();
  await upload('result.json',previousResult);
  await button(page,'Check saved result').click();
  await expect(page.getByText('Saved result matches the new check.')).toBeVisible();
  await button(page,'Save to this browser').click();
  await expect(button(page,'Save to this browser')).toHaveCount(0);
  const before=await records(page);
  expect(before).toHaveLength(2);
  await page.reload();await shelf(page);
  await page.getByRole('region',{name:'Saved challenges',exact:true}).getByRole('button',{name:'Open saved challenge'}).click();
  await button(page,'Edit a copy').press('Enter');
  await expect(page.getByLabel('Challenge title')).toHaveValue(original.title);
  await expect(page.getByRole('combobox',{name:'Objective 1',exact:true})).toHaveValue(original.objectives[0].metric);
  await expect(page.getByLabel('Budget',{exact:true})).toHaveValue(String(original.budget));
  await page.getByText('Exact timing',{exact:true}).click();
  await expect(page.getByLabel('Duration in ticks')).toHaveValue(String(original.duration));
  await expect(page.getByLabel('Hold ticks 1')).toHaveValue(String(original.objectives[0].holdTicks));
  await page.getByLabel('Challenge title').fill('Dryland trial copy');
  await button(page,'Save challenge').click();
  await expect(page.getByRole('alert')).toContainText('name alone');
  expect(await records(page)).toEqual(before);
  await page.getByLabel('Budget',{exact:true}).fill(String(original.budget+1));
  await button(page,'Save challenge').click();
  await expect(page.getByRole('status')).toContainText('Saved in this browser');
  const after=await records(page);
  expect(after).toHaveLength(3);
  expect(after.filter(r=>before.some(old=>old.id===r.id))).toEqual(before);
  const copy:ChallengeDefinition=JSON.parse(after.find(r=>!before.some(old=>old.id===r.id))!.json);
  expect(copy.title).toBe('Dryland trial copy');
  expect(copy.start).toEqual(original.start);
  expect(copy.id).not.toBe(original.id);
  expect(comparableChallenges(copy,original)).toBe(false);
  const kept=JSON.parse(after.find(r=>r.id==='attempt/'+previousResult.attemptId)!.json);
  expect(verifyChallenge(kept).matched).toBe(true);
  await button(page,'Test challenge').click();
  const downloading=page.waitForEvent('download');
  await button(page,'Export attempt').click();
  const output=await downloading;
  const begun:ChallengeEvidence=JSON.parse(await readFile((await output.path())!,'utf8'));
  expect(begun.definition).toEqual(copy);
  expect(begun.checkpoint).toEqual(copy.start);
  expect(begun.progress.remaining).toBe(original.budget+1);
  expect(errors).toEqual([]);
});
