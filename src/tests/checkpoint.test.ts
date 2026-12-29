import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_CHECKPOINT_BYTES, MAX_WORLD_TICKS, parseCheckpoint, type WorldCheckpoint } from '../engine/Checkpoint';
import { Simulation } from '../engine/Simulation';
import { livingWorldConfig } from '../experiments/livingWorld';

function livingFixture() {
  const config = livingWorldConfig('meadow', 24, 'constant');
  Object.assign(config.world, { width: 240, height: 240, obstacles: 2 });
  Object.assign(config.agents, { population: 8, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0,
    reproductionThreshold: 60, maxAge: 18, metabolism: 0.2 });
  Object.assign(config.simulation, { decisionInterval: 7, sampleInterval: 19, historyLimit: 5,
    maxPopulation: 48, fixedDeltaTime: 0.1 });
  Object.assign(config.controllers.forager.parameters, { mutationRate: 1, mutationMagnitude: 0.3 });
  const sim = new Simulation(config);
  sim.step(172);
  sim.applyEnvironment({ regeneration: 1.125 });
  return sim;
}
const fixture = livingFixture().checkpoint();

describe('resumable live worlds', () => {
  it('preserves complete state and future observations across a mid-interval file round trip', () => {
    const original = livingFixture(), saved = original.checkpoint();
    expect(saved.tick % 7).not.toBe(0);
    expect(saved.tick % 19).not.toBe(0);
    expect(saved.history).toHaveLength(5);
    expect(saved.events.length).toBeGreaterThan(0);
    expect(saved.agents.some(a => a.memory.food !== null)).toBe(true);
    expect(saved.actions.length).toBeGreaterThan(0);
    expect(saved.genetics!.final).toMatchObject({ heritableBirths: 6, mutatedOffspring: 6, heritableDeaths: 5, extinctLineages: 2 });
    const restored = Simulation.restore(JSON.stringify(saved));
    expect(restored.checkpoint()).toEqual(saved);
    saved.agents[0].x = 1;
    saved.terrain = null;
    expect(restored.agents[0].x).toBe(original.agents[0].x);
    for (const count of [1, 3, 21, 45]) {
      for (const sim of [original, restored]) { sim.applyEnvironment({ metabolism: .75 }); sim.step(count); }
      expect(restored.checkpoint()).toEqual(original.checkpoint());
      expect(restored.result('same')).toEqual(original.result('same'));
    }
  });

  const corruptions: [string, (c: WorldCheckpoint) => void][] = [
    ['version', c => { Object.assign(c,{ version: 99 }); }],
    ['controller version', c => { c.controllerVersions['heritable-forager'] = 'obsolete'; }],
    ['duplicated animal', c => { c.agents[1].id = c.agents[0].id; }],
    ['duplicated resource', c => { c.food[1].id = c.food[0].id; }],
    ['nonfinite velocity', c => { c.agents[0].vx = Infinity; }],
    ['unknown cached action owner', c => { c.actions[0][0] = c.nextAgentId; }],
    ['missing cached action', c => { c.actions.length = 0; }],
    ['unknown food memory', c => { c.agents[0].memory.food!.id = c.nextFoodId; }],
    ['fabricated lineage', c => { c.genetics!.lineages[0].living++; }],
    ['mismatched expressed genome', c => { c.agents[0].traits.genome![0] = .666; }],
    ['false allocator', c => { c.nextAgentId++; }],
    ['impossible live config', c => { c.config.resources.regeneration = 9; }],
    ['terrain mismatch', c => { (c.terrain!.cells as string[])[0] = 'water'; }],
    ['missing resource without removal command', c => { c.food.pop(); }],
    ['moved food without planting command', c => { c.food[0].x += .01; }],
    ['missing rock without removal command', c => { c.obstacles.pop(); }],
    ['rock covering creature', c => { Object.assign(c.agents[0], { x: c.obstacles[0].x, y: c.obstacles[0].y }); }],
    ['corrupt history', c => { c.history[0].tick++; }],
    ['conflicting census and genetics', c => { c.history[0].species.forager--; c.history[0].species.hunter++; }],
    ['future event', c => { c.events[0].tick = c.tick + 1; }],
  ];
  it.each(corruptions)('rejects %s before adopting imported data', (_label, change) => {
    const invalid = structuredClone(fixture);
    change(invalid);
    expect(() => Simulation.restore(invalid)).toThrow();
  });
  it('bounds file bytes before parsing', () => {
    expect(() => parseCheckpoint('§'.repeat(MAX_CHECKPOINT_BYTES / 2 + 1))).toThrow('16 MiB');
  });
  it('rejects a step beyond the checkpoint horizon without advancing partway', () => {
    const sim = livingFixture();
    sim.tick = MAX_WORLD_TICKS - 1;
    const before = sim.checkpoint();
    expect(() => sim.step(2)).toThrow('10,000,000');
    expect(sim.checkpoint()).toEqual(before);
  });
  it('continues the exported live world through the headless process', async () => {
    const directory = await mkdtemp(join(tmpdir(),'traittide-checkpoint-'));
    try {
      const source = join(directory,'source.json'), target = join(directory,'continued.json');
      await writeFile(source, JSON.stringify(fixture));
      const run = (args: string[]) => spawnSync(process.execPath,['--import','tsx','scripts/headless.ts','--checkpoint',source,...args],{encoding:'utf8', timeout:30000});
      const processResult = run(['--ticks','11','--output',target]);
      expect(processResult.status, processResult.stderr).toBe(0);
      const expected = livingFixture(); expected.step(11);
      expect(parseCheckpoint(await readFile(target,'utf8'))).toEqual(expected.checkpoint());
      expect(run(['--ticks','100001']).status).toBe(1);
      expect(run(['--ticks','1','--output',source]).status).toBe(1);
      expect(JSON.parse(await readFile(source,'utf8'))).toEqual(fixture);
    } finally { await rm(directory,{recursive:true,force:true}); }
  }, 30000);
  it('rejects unchanged fingerprints with altered measurements in CLI evidence replay', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'traittide-evidence-'));
    try {
      const result = livingFixture().result();
      result.summary.averageEnergy += 1;
      const source = join(directory, 'result.json');
      await writeFile(source, JSON.stringify(result));
      const run = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/headless.ts', '--input', source],
        { encoding: 'utf8', timeout: 30000 });
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('summary.averageEnergy');
      expect(run.stdout).toBe('');
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
});
