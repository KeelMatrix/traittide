import { describe, expect, it } from 'vitest';
import type { GeneticsState } from '../analytics/Genetics';
import { Simulation } from '../engine/Simulation';
import { cloneConfig, DEFAULT_CONFIG } from '../experiments/config';
import { validateGeneticsState } from '../experiments/geneticsPersistence';
import { parseExperiment } from '../experiments/experimentFile';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';

function simulation(mutationRate = 0.1, founderSpread = 0.2): Simulation {
  const config = cloneConfig(DEFAULT_CONFIG);
  config.agents.population = 24;
  config.agents.hunterRatio = config.agents.cooperativeRatio = config.agents.randomRatio = 0;
  config.world = { width: 500, height: 500, obstacles: 1 };
  config.resources.count = 120;
  config.simulation.sampleInterval = 60;
  config.simulation.historyLimit = 10;
  config.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS, mutationRate, founderSpread } };
  return new Simulation(config);
}

const fixtureSimulation = simulation();
fixtureSimulation.step(1800);
const fixture = fixtureSimulation.result();
const copy = (): GeneticsState => structuredClone(fixture.genetics!);
const parse = (value: unknown): GeneticsState => validateGeneticsState(value, fixture.config, fixture.summary, fixture.series);

describe('genetics result persistence', () => {
  it('rejects an ecological sample that contradicts the same tick in the genetics history', () => {
    const result = structuredClone(fixture);
    const sample = result.series[1];
    sample.species.forager--;
    sample.species.hunter++;
    expect(() => parseExperiment(JSON.stringify(result))).toThrow(/ecological sample/);
  });

  it('round-trips real bounded-history ecosystem measurements into fully detached data', () => {
    expect(fixture.genetics!.final.heritableBirths).toBeGreaterThan(0);
    expect(fixture.genetics!.final.maxGeneration).toBeGreaterThan(0);
    const input = JSON.parse(JSON.stringify(fixture.genetics)) as GeneticsState;
    const result = parse(input);
    expect(result).toEqual(input);
    expect(result.history).toHaveLength(10);
    expect(result.history[0].tick).toBeGreaterThan(0);
    result.founders[0].genome[0] = 0;
    result.final.meanGenes[0] = 0;
    result.lineages[0].births++;
    expect(input).toEqual(fixture.genetics);
  });

  it('round-trips tick zero, zero mutation, and isogenic controls', () => {
    for (const [rate, spread, ticks] of [[0.1, 0.2, 0], [0, 0.2, 900], [0, 0, 900]]) {
      const sim = simulation(rate, spread);
      sim.step(ticks);
      const result = sim.result();
      expect(validateGeneticsState(JSON.parse(JSON.stringify(result.genetics)), result.config, result.summary, result.series)).toEqual(result.genetics);
    }
  });

  it('round-trips a configured ecosystem with no initial heritable foragers', () => {
    const config = cloneConfig(DEFAULT_CONFIG);
    config.agents.population = 10;
    config.agents.hunterRatio = 1;
    config.agents.cooperativeRatio = config.agents.randomRatio = 0;
    config.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
    const sim = new Simulation(config);
    sim.step(30);
    const result = sim.result();
    expect(result.genetics!.final.population).toBe(0);
    expect(validateGeneticsState(result.genetics, result.config, result.summary, result.series)).toEqual(result.genetics);
  });

  it.each([null, undefined, [], 12, 'invalid'])('rejects a non-object state: %s', value => {
    expect(() => parse(value)).toThrow();
  });

  const malformed: [string, (state: GeneticsState) => void][] = [
    ['unsupported version', state => { (state as { version: number }).version = 2; }],
    ['parameter mismatch', state => { state.parameters.mutationRate = 0.9; }],
    ['unknown field', state => { Object.assign(state, { unexpected: true }); }],
    ['invalid seed', state => { state.seed++; }],
    ['invalid initial RNG', state => { state.initialRandomState++; }],
    ['invalid founder RNG', state => { state.postFounderRandomState++; }],
    ['negative current RNG', state => { state.randomState = -1; }],
    ['fractional current RNG', state => { state.randomState = 0.5; }],
    ['NaN gene mean', state => { state.final.meanGenes[0] = NaN; }],
    ['infinite variance', state => { state.final.geneVariances[0] = Infinity; }],
    ['wrong gene length', state => { state.final.meanGenes.pop(); }],
    ['excess variance', state => { state.final.geneVariances[0] = 0.3; }],
    ['fabricated diversity', state => { state.final.diversity += 0.01; }],
    ['fabricated gene mean', state => { state.final.meanGenes[0] += 0.01; }],
    ['wrong final tick', state => { state.final.tick--; }],
    ['wrong initial tick', state => { state.initial.tick++; }],
    ['invented initially extinct lineage', state => { state.initial.livingLineages--; state.initial.extinctLineages++; }],
    ['wrong metric time', state => { state.final.time++; }],
    ['negative population', state => { state.final.population = -1; }],
    ['population imbalance', state => { state.final.heritableBirths++; }],
    ['too many mutations', state => { state.final.mutatedOffspring = state.final.heritableBirths + 1; }],
    ['invalid mean generation', state => { state.final.meanGeneration = state.final.maxGeneration + 1; }],
    ['wrong founder count', state => { state.founders.pop(); }],
    ['duplicate founder ID', state => { state.founders[1].agentId = state.founders[0].agentId; }],
    ['wrong founder genome', state => { state.founders[0].genome[0] += 0.001; }],
    ['duplicate lineage', state => { state.lineages[1].lineageId = state.lineages[0].lineageId; }],
    ['missing lineage', state => { state.lineages.pop(); }],
    ['lineage birth imbalance', state => { state.lineages[0].births++; }],
    ['lineage living imbalance', state => { state.lineages[0].living++; }],
    ['invalid extinction tick', state => { state.lineages[0].extinctAtTick = fixture.ticks + 1; }],
    ['duplicate living agent', state => { state.livingAgents.push(structuredClone(state.livingAgents[0])); }],
    ['invalid parent', state => { state.livingAgents[0].parentId = state.livingAgents[0].agentId; }],
    ['unknown living lineage', state => { state.livingAgents[0].lineageId = 999; }],
    ['invalid living genome', state => { state.livingAgents[0].genome[0] = -0.1; }],
    ['missing history', state => { state.history.pop(); }],
    ['duplicate history tick', state => { state.history[1].tick = state.history[0].tick; }],
    ['oversized history', state => { state.history.push(structuredClone(state.history.at(-1)!)); }],
    ['fabricated endpoint history', state => { state.history.at(-1)!.meanGenes[0] += 0.01; }],
  ];
  it.each(malformed)('rejects %s', (_name, change) => {
    const state = copy();
    change(state);
    expect(() => parse(state)).toThrow();
  });
});
