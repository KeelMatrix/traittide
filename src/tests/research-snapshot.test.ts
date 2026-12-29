import { describe, expect, it } from 'vitest';
import { researchHistory } from '../analytics/ResearchSnapshot';
import { Simulation } from '../engine/Simulation';
import { cloneConfig, DEFAULT_CONFIG } from '../experiments/config';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';

function simulation() {
  const config = cloneConfig(DEFAULT_CONFIG);
  config.agents.population = 12;
  config.simulation.sampleInterval = 1;
  config.simulation.historyLimit = 300;
  config.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
  return new Simulation(config);
}

describe('bounded research snapshot', () => {
  it('isolates chart history and exported samples from future checkpoints', () => {
    const sim = simulation();
    sim.step(20);
    const original = sim.checkpoint();
    const snapshot = sim.snapshot(), result = sim.result();
    expect(snapshot.history.map(row => row.tick)).toEqual(original.history.map(row => row.tick));
    expect(result.series).toEqual(original.history);
    snapshot.history[0].species.forager = 999;
    snapshot.history.pop();
    result.series[0].counters.behaviorSeconds.searching = 999;
    result.series[0].behaviors.resting = 999;
    expect(sim.checkpoint()).toEqual(original);
    expect(snapshot.history[0]).not.toHaveProperty('counters');
    sim.step();
    expect(snapshot.history).toHaveLength(20);
  });

  it('keeps both endpoints, original ordered samples, and a strict preview bound', () => {
    const sim = simulation(); sim.step(400);
    const source = sim.geneticsState()!.history, preview = researchHistory(source);
    expect(preview).toHaveLength(160);
    expect(preview[0]).toEqual(source[0]); expect(preview.at(-1)).toEqual(source.at(-1));
    expect(new Set(preview.map(m => m.tick)).size).toBe(160);
    expect(preview.every(m => source.some(s => JSON.stringify(s) === JSON.stringify(m)))).toBe(true);
    expect(preview.every((m, i) => i === 0 || m.tick > preview[i - 1].tick)).toBe(true);
    expect(sim.snapshot().geneticsResearch!.retainedSamples).toBe(300);
    expect(sim.result().genetics!.history).toHaveLength(300);
  });

  it('detaches research arrays and leaves numerical state and RNG unchanged', () => {
    const sim = simulation(); sim.step(20);
    const state = sim.geneticsState(), hash = sim.stateHash();
    const snapshot = sim.snapshot().geneticsResearch!;
    snapshot.initial.meanGenes[0] = 99;
    snapshot.history[0].meanGenes[0] = 99;
    snapshot.founders[0].genome[0] = 99;
    snapshot.lineages[0].living = 99;
    expect(sim.geneticsState()).toEqual(state); expect(sim.stateHash()).toBe(hash);
  });

  it('leaves baseline snapshots free of genetics payloads and handles empty histories', () => {
    const snapshot = new Simulation(DEFAULT_CONFIG).snapshot();
    expect(snapshot.geneticsResearch).toBeUndefined(); expect(researchHistory([])).toEqual([]);
    expect(researchHistory(simulation().geneticsHistory)).toHaveLength(1);
  });

  it.each([0, 1, 1.5, 5001, NaN, Infinity])('rejects invalid preview limit %s', limit => {
    expect(() => researchHistory([], limit)).toThrow();
  });
});
