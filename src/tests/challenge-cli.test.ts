import { afterAll, describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChallengeEvidence } from '../challenges/Challenge';

const dir = mkdtempSync(join(tmpdir(),'traittide-rescue-cli-'));
const at = (name: string) => join(dir,name);
const cli = (...args: string[]) => spawnSync(process.execPath, ['--import','tsx','scripts/challenge.ts', ...args], {encoding:'utf8',timeout:15000,maxBuffer:3_000_000});
afterAll(()=>rmSync(dir,{recursive:true,force:true}));

describe('bounded rescue CLI', () => {
  it('persists and resumes a real plan, preserving the original and comparing full evidence', () => {
    const start=at('start.json'), mid=at('paused.json'), final=at('final.json'), plan=at('plan.json');
    expect(cli('definition','--scenario','meadow-refuge','--output',start).status).toBe(0);
    const valid=cli('validate','--input',start);
    expect(JSON.parse(valid.stdout)).toMatchObject({validStructure:true,format:'traittide-challenge'});
    writeFileSync(plan,JSON.stringify([{elapsed:0,action:{tool:'plant',cells:[181]}}]));
    expect(cli('run','--input',start,'--plan',plan,'--ticks','4','--output',mid).status).toBe(0);
    const original=readFileSync(mid,'utf8');
    expect(JSON.parse(original).progress.status).toBe('active');
    expect(cli('run','--input',mid,'--output',final).status).toBe(0);
    expect(readFileSync(mid,'utf8')).toBe(original);
    const matched=cli('verify','--input',final);
    expect(matched.status).toBe(0);
    const checked=JSON.parse(matched.stdout);
    expect(checked.matched).toBe(true);
    expect(checked.recomputed).toEqual(checked.original);
    const claim:ChallengeEvidence=checked.original;
    expect(claim.progress).toMatchObject({status:'succeeded',elapsed:100,spent:2});
    claim.progress.measurements.foodEnergy+=1;
    const edited=at('altered.json');
    writeFileSync(edited,JSON.stringify(claim));
    const mismatch=cli('verify','--input',edited);
    expect(mismatch.status).toBe(2);
    expect(JSON.parse(mismatch.stdout)).toMatchObject({matched:false,original:claim,recomputed:checked.recomputed});
    expect(JSON.parse(mismatch.stdout).mismatch).toContain('foodEnergy');
  },20000);

  it('bounds input, options and write destinations and keeps diagnostics off stdout', () => {
    const path=at('keep.json');
    writeFileSync(path,'untouched');
    const protectedFile=cli('definition','--scenario','open-shore','--output',path);
    expect(protectedFile.status).toBe(1);
    expect(readFileSync(path,'utf8')).toBe('untouched');
    const huge=at('oversized.json');
    writeFileSync(huge,Buffer.alloc(12*1024*1024+1));
    for(const args of [['verify','--input',huge],['run','--scenario','meadow-refuge','--ticks','101'],
      ['run','--scenario','lean-season','--variant-seed','5','--solution'], ['run','--scenario','open-shore','--alternative','--shortfall'], ['list','--ticks','1']]) {
      const rejected=cli(...args);
      expect(rejected.status).toBe(1);
      expect(rejected.stderr).toContain('TraitTide challenge:');
      expect(rejected.stdout).toBe('');
    }
  },15000);

  it('runs the curated solution and records explicit abandonment separately', () => {
    const solved=cli('run','--scenario','lean-season','--solution');
    expect(solved.status).toBe(0);
    expect(JSON.parse(solved.stdout).progress).toMatchObject({status:'succeeded',elapsed:120,remaining:0});
    const planted=cli('run','--scenario','lean-season','--alternative');
    expect(planted.status).toBe(0);
    expect(JSON.parse(planted.stdout).progress).toMatchObject({status:'succeeded',remaining:1,measurements:{originalFamilies:3}});
    const left=cli('run','--scenario','lean-season','--abandon','--ticks','4');
    const abandoned=JSON.parse(left.stdout);
    expect(abandoned.progress).toMatchObject({status:'abandoned',elapsed:4,remaining:5});
    expect(abandoned.attemptId).not.toBe(JSON.parse(solved.stdout).attemptId);
  });
});
