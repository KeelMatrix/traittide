import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { ChallengeEvidence } from '../src/challenges/Challenge';

test.use({hasTouch:true});
const button=(page: Page,name: string)=>page.getByRole('button',{name,exact:true});
async function start(page: Page,name: string) {
  await page.goto('./'); await button(page,'Try a challenge').click();
  await page.getByRole('article',{name}).getByRole('button',{name:'Start challenge'}).click();
  await expect(page.getByRole('heading',{name,level:1})).toBeVisible();
}
async function evidence(page:Page,terminal=false):Promise<ChallengeEvidence> {
  const waiting=page.waitForEvent('download'); await button(page,terminal?'Export result':'Export attempt').click();
  const file=await waiting; return JSON.parse(await readFile((await file.path())!,'utf8'));
}
async function mapPoint(map:Locator,world:{width:number;height:number},x:number,y:number) {
  await map.scrollIntoViewIfNeeded();
  const box=(await map.boundingBox())!, zoom=Math.min(box.width/world.width,box.height/world.height);
  return {x:box.x+box.width/2+zoom*(x-world.width/2),y:box.y+box.height/2+zoom*(y-world.height/2)};
}
async function play(page:Page) {
  await page.getByLabel('Playback speed').selectOption('5');
  await button(page,'Run').press('Enter');
  await expect(page.getByRole('heading',{name:'Rescue succeeded'})).toBeFocused({timeout:12000});
}

test('Meadow inspection, help, panning and touch leave the paused world intact until a tool is chosen',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await start(page,'Meadow refuge');
  for (const locator of [button(page,'Save attempt'),button(page,'Plant food'),page.getByTestId('rescue-budget'),
    page.getByRole('link',{name:/Goal.*living creatures/i}),button(page,'Run')]) {
    await expect(locator).toBeInViewport();
  }
  const before=await evidence(page), world=before.checkpoint.config.world, grazer=before.checkpoint.agents[0];
  const map=page.getByRole('application',{name:'Rescue habitat map'}), pos=await mapPoint(map,world,grazer.x,grazer.y);
  await expect(button(page,'Inspect')).toHaveAttribute('aria-pressed','true');
  await page.touchscreen.tap(pos.x,pos.y);
  await expect(page.getByText(/(Hare|Badger) #\d+/)).toBeVisible();
  await button(page,'Pan').click(); await map.press('ArrowRight'); await button(page,'Fit habitat').click();
  await page.getByText('Need a hint?',{exact:true}).click();
  await page.getByText('Another hint',{exact:true}).click();
  expect(await evidence(page)).toEqual(before);
  await button(page,'Plant food').press('Enter');
  await expect(button(page,'Plant food')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('2 credits for 1 cell',{exact:false})).toBeVisible();
  const terrain=before.checkpoint.terrain!, place=await mapPoint(map,world,1.5*terrain.width/terrain.cols,10.5*terrain.height/terrain.rows);
  await page.touchscreen.tap(place.x,place.y);
  await expect(page.getByTestId('rescue-budget')).toHaveText('2 / 4 credits');
  await expect(page.getByText('Last change applied · Plant food · 2 credits spent')).toBeVisible();
  await expect(page.getByText('1 edible patch',{exact:true})).toBeVisible();
  await expect(page.getByText('This cell has food. Choose another site to plant again.',{exact:true})).toBeVisible();
  await map.press('Escape'); await expect(button(page,'Inspect')).toHaveAttribute('aria-pressed','true');
  await play(page);
  const after=await evidence(page,true);
  expect(after.commands.map(c=>[c.action.tool,c.cost])).toEqual([['plant',2]]);
  expect(after.progress.measurements.population).toBe(6);
  expect(after.checkpoint.counters.feedingEvents-before.checkpoint.counters.feedingEvents).toBe(52);
  await expect(page.getByRole('region',{name:'Rescue succeeded'})).toContainText('52 feeding events');
});

test('Lean season allows an explicit regrowth choice and measures the starting families through recovery',async({page})=>{
  await start(page,'The lean season');
  await button(page,'Set food regrowth').click();
  await expect(button(page,'Apply regrowth')).toBeDisabled();
  await expect(page.getByText('Choose a different rate to change regrowth.')).toBeVisible();
  await page.getByLabel('Food regeneration').fill('7'); await button(page,'Apply regrowth').click();
  await expect(page.getByTestId('rescue-budget')).toHaveText('0 / 5 credits');
  await play(page);
  const region=page.getByRole('region',{name:'Rescue succeeded'});
  await expect(region).toContainText('Starting families still here'); await expect(region).toContainText('Met · 3 families · minimum 3');
  await expect(region).toContainText('recorded season is recovery');
  expect((await evidence(page,true)).progress.elapsed).toBe(120);
});

test('Open shore shows the price before release and counts actual shallow habitat and a subsequent birth',async({page})=>{
  await start(page,'Open shore');
  const before=await evidence(page), terrain=before.checkpoint.terrain!, world=before.checkpoint.config.world;
  const map=page.getByRole('application',{name:'Rescue habitat map'});
  const at=(col:number,row:number)=>mapPoint(map,world,(col-.5)*terrain.width/terrain.cols,(row-.5)*terrain.height/terrain.rows);
  await button(page,'Plant food').click();
  const deep=await at(9,7); await page.mouse.move(deep.x,deep.y);
  await expect(page.getByText('Food plants need traversable ground clear of rocks.',{exact:true})).toBeVisible();
  await page.mouse.click(deep.x,deep.y); expect(await evidence(page)).toEqual(before);
  await button(page,'Make water shallow').click();
  const a=await at(9,7), b=await at(10,7);
  await page.mouse.move(a.x,a.y); await page.mouse.down(); await page.mouse.move(b.x,b.y,{steps:5});
  await expect(page.getByText('2 credits for 2 cells',{exact:false})).toBeVisible();
  await expect(page.getByTestId('rescue-budget')).toHaveText('4 / 4 credits');
  await page.mouse.up(); await expect(page.getByTestId('rescue-budget')).toHaveText('2 / 4 credits');
  await button(page,'Plant food').click();
  await page.getByText('Choose a cell by number',{exact:true}).click();
  await page.getByLabel('Column',{exact:true}).fill('9'); await page.getByLabel('Row',{exact:true}).fill('7');
  await button(page,'Apply to cell').press('Enter');
  await expect(page.getByTestId('rescue-budget')).toHaveText('0 / 4 credits');
  await play(page);
  const after=await evidence(page,true);
  expect(after.commands.map(c=>c.cost)).toEqual([2,2]);
  expect(after.progress.measurements).toMatchObject({restoredCrossings:2,births:1});
  expect(after.progress.elapsed).toBe(95);
  const region=page.getByRole('region',{name:'Rescue succeeded'});
  await expect(region).toContainText('Deep-water cells made shallow'); await expect(region).toContainText('Births since the start');
});
