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
  // Pause delivery of one actual database open, before the write transaction.
  await page.evaluate(()=>{
    const open=IDBFactory.prototype.open;
    IDBFactory.prototype.open=function(name,version) {
      const request=open.call(this,name,version);
      if(name==='traittide-rescue-v1') {
        IDBFactory.prototype.open=open;
        request.addEventListener('success',event=>{
          event.stopImmediatePropagation();
          (window as unknown as {releaseSave:()=>void}).releaseSave=()=>request.dispatchEvent(new Event('success'));
        },{once:true});
      }
      return request;
    };
  });
  await button(page,'Save challenge').click();
  await page.waitForFunction(()=>typeof (window as unknown as {releaseSave?:()=>void}).releaseSave==='function');
  await expect(page.getByLabel('Challenge title')).toBeDisabled();
  await expect(page.getByLabel('Budget',{exact:true})).toBeDisabled();
  await page.evaluate(()=>(window as unknown as {releaseSave:()=>void}).releaseSave());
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
  await page.getByText('Advance or abandon attempt',{exact:true}).click();
  page.once('dialog',dialog=>dialog.accept());
  await button(page,'Abandon attempt').click();
  await button(page,'Edit challenge rules').click();
  await expect(page.getByLabel('Challenge title')).toHaveValue(copy.title);
  expect(errors).toEqual([]);
});

test('a curated mission opened from a personal authoring session cannot edit an unrelated draft',async({page})=>{
  await page.goto('./');await button(page,'Start this world').click();
  await button(page,'Create challenge from this world').click();
  await button(page,'Back to saved challenges').click();
  await page.getByRole('article',{name:'Meadow refuge'}).getByRole('button',{name:'Start challenge'}).click();
  await page.getByText('Advance or abandon attempt',{exact:true}).click();
  page.once('dialog',dialog=>dialog.accept());
  await button(page,'Abandon attempt').click();
  await expect(page.getByRole('heading',{name:'Attempt abandoned'})).toBeVisible();
  await expect(button(page,'Edit challenge rules')).toHaveCount(0);
  await button(page,'Return to Living Worlds').click();
  await expect(button(page,'Create challenge from this world')).toBeFocused();
});

test('an in-flight comparison keeps the selected record paired with its checked outcome',async({page})=>{
  const start=createScenario('lean-season');
  const make=(id:string,ticks:number)=>{
    const session=new ChallengeSession(start,id);session.step(ticks);session.abandon();return session.evidence();
  };
  const first=make('compare-focus-first',3),other=make('compare-focus-other',12);
  await page.goto('./');await shelf(page);
  const upload=(file:ChallengeEvidence)=>page.getByLabel('Import challenge file').setInputFiles({
    name:'result.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file)),
  });
  await upload(other);await button(page,'Check saved result').click();
  await button(page,'Save to this browser').click();await button(page,'Close review').click();
  await upload(first);await button(page,'Check saved result').click();
  const chooser=page.getByRole('combobox',{name:'Comparison attempt'});
  await chooser.selectOption('attempt/'+other.attemptId);
  await page.evaluate(()=>{
    const send=Worker.prototype.postMessage;
    Worker.prototype.postMessage=function(message) {
      if(message?.type==='verify'){
        Worker.prototype.postMessage=send;
        (window as unknown as {releaseCheck:()=>void}).releaseCheck=()=>send.call(this,message);
      } else send.call(this,message);
    };
  });
  await button(page,'Compare').click();
  await page.waitForFunction(()=>typeof (window as unknown as {releaseCheck?:()=>void}).releaseCheck==='function');
  await expect(chooser).toBeDisabled();await expect(chooser).toHaveValue('attempt/'+other.attemptId);
  await page.evaluate(()=>(window as unknown as {releaseCheck:()=>void}).releaseCheck());
  const times=page.getByRole('row').filter({has:page.getByRole('rowheader',{name:'Time in world'})});
  await expect(times.getByRole('cell').first()).toHaveText('0.3 s');
  await expect(times.getByRole('cell').last()).toHaveText('1.2 s');
  await expect(chooser).toBeEnabled();
});
