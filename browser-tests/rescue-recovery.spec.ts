import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { parseChallengeFile, verifyChallenge } from '../src/challenges/Challenge';

const btn=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
async function openMeadow(page:Page) {
  await page.goto('./');
  await btn(page,'Try a challenge').click();
  await page.getByRole('article',{name:'Meadow refuge'}).getByRole('button',{name:'Start challenge'}).click();
  await expect(page.getByRole('application',{name:'Rescue habitat map'})).toBeVisible();
}
async function exported(page:Page) {
  const pending=page.waitForEvent('download');
  await btn(page,'Export attempt').click();
  const file=await pending;
  const data=parseChallengeFile(await readFile((await file.path())!,'utf8'));
  if(data.format!=='traittide-attempt')throw new Error('Expected a resumable attempt');
  return data;
}
test('an unreadable rescue shelf entry cannot be overwritten by a measured attempt',async({page})=>{
  await openMeadow(page);await btn(page,'Save attempt').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  const mutate=async(value:string|null)=>page.evaluate(replacement=>new Promise<string>((resolve,reject)=>{
    const req=indexedDB.open('traittide-rescue-v1',1);
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('records',replacement===null?'readonly':'readwrite');
      const store=tx.objectStore('records'),read=store.getAll();let stored='';
      read.onsuccess=()=>{const row=read.result[0];stored=replacement??row.json;if(replacement!==null)store.put({...row,json:replacement});};
      tx.oncomplete=()=>{db.close();resolve(stored);};tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }),value);
  await mutate('unreadable');
  await btn(page,'Step').click();await btn(page,'Save attempt').click();
  await expect(page.getByRole('alert')).toContainText(/damaged|invalid/i);
  expect((await exported(page)).progress.elapsed).toBe(1);
  expect(await mutate(null)).toBe('unreadable');
  await expect(page.getByText('Unsaved attempt',{exact:true})).toBeVisible();
});

async function enableWorkerFault(page:Page) {
  await page.addInitScript(()=>{
    const Original=window.Worker;
    window.Worker=class extends Original{
      constructor(url:URL|string,options?:WorkerOptions){
        super(url,options);
        if(String(url).includes('ChallengeWorker')){
          (window as unknown as { stopRescue:()=>void }).stopRescue=()=>{
            this.terminate();
            this.dispatchEvent(new ErrorEvent('error',{message:'Challenge worker interrupted by test'}));
          };
        }
      }
    };
  });
}
test('worker failure preserves the last accepted rescue intervention for export and recovery',async({page})=>{
  await enableWorkerFault(page);
  await openMeadow(page);await btn(page,'Save attempt').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  await btn(page,'Plant food').click();
  await page.getByText('Choose a cell by number',{exact:true}).click();
  await btn(page,'Apply to cell').click();
  await expect(page.getByText('Unsaved attempt',{exact:true})).toBeVisible();
  await page.evaluate(()=>(window as unknown as { stopRescue:()=>void }).stopRescue());
  await expect(page.getByRole('alert')).toContainText(/captured|stopped|interrupted/i);
  const last=await exported(page);
  expect(last.progress.spent).toBe(2);expect(last.commands).toHaveLength(1);
  expect(verifyChallenge(last).matched).toBe(true);
  await btn(page,'Recover last capture').click();
  await expect(page.getByRole('status')).toContainText('Recovered captured world tick '+last.progress.tick);
  await expect(page.getByText('Unsaved attempt',{exact:true})).toBeVisible();
  await btn(page,'Step').click();
  await expect(page.getByTestId('rescue-elapsed')).toHaveText('1');
  await btn(page,'Save attempt').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  const recovered=await exported(page);
  expect(recovered.progress.spent).toBe(last.progress.spent);
  expect(recovered.commands).toEqual(last.commands);
});

test('an uncommitted result stays unsaved after a worker fault despite an older saved attempt',async({page})=>{
  await enableWorkerFault(page);
  page.on('dialog',dialog=>dialog.accept());
  await openMeadow(page);
  await btn(page,'Save attempt').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  const original=await exported(page);
  await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value,key) {
      const request=put.call(this,value,key);
      if(this.transaction.db.name==='traittide-rescue-v1') {
        const tx=this.transaction;
        request.addEventListener('success',()=>{
          Object.defineProperty(tx,'error',{value:new DOMException('Injected result quota','QuotaExceededError')});
          tx.abort();
        });
      }
      return request;
    };
    (window as unknown as {allowResultSave:()=>void}).allowResultSave=()=>{IDBObjectStore.prototype.put=put;};
  });
  await page.getByText('Advance or abandon attempt',{exact:true}).click();
  await btn(page,'Abandon attempt').click();
  await expect(page.getByRole('alert')).toContainText('quota');
  await btn(page,'Manage saved records').click();
  const manager=page.getByRole('dialog',{name:'Manage saved records'});
  await expect(manager).toContainText('has ended');
  await manager.getByRole('button',{name:'Back to result'}).click();
  await page.evaluate(()=>(window as unknown as {stopRescue:()=>void}).stopRescue());
  await btn(page,'Recover last capture').click();
  await expect(btn(page,'Recover last capture')).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Attempt abandoned'})).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('quota');
  await expect(page.getByText('Unsaved result',{exact:true})).toBeVisible();
  const committed=()=>page.evaluate(()=>new Promise<{revision:number;json:string}>((resolve,reject)=>{
    const open=indexedDB.open('traittide-rescue-v1',1);
    open.onerror=()=>reject(open.error);open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('records','readonly'),get=tx.objectStore('records').getAll();
      tx.oncomplete=()=>{db.close();resolve(get.result[0]);};tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }));
  const before=await committed();
  expect(before.revision).toBe(1);expect(JSON.parse(before.json)).toEqual(original);
  await page.evaluate(()=>(window as unknown as {allowResultSave:()=>void}).allowResultSave());
  await btn(page,'Save result').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  const after=await committed(),result=JSON.parse(after.json);
  expect(after.revision).toBe(2);expect(result.attemptId).toBe(original.attemptId);
  expect(result.progress.status).toBe('abandoned');expect(verifyChallenge(result).matched).toBe(true);
});
