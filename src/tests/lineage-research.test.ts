import { describe, expect, it } from 'vitest';
import { buildLineageSummaries, freezeAgentStrategy } from '../analytics/LineageResearch';
import type { LineageRecord } from '../analytics/Genetics';
import { Simulation } from '../engine/Simulation';
import type { Agent } from '../engine/types';
import { genomeToParameters, type Genome } from '../evolution/Genome';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';
import { cloneConfig, DEFAULT_CONFIG, validateConfig } from '../experiments/config';
import { parseExperiment } from '../experiments/ExperimentRunner';

const genes = (value: number): Genome => [value, value, value, value, value, value, value, value];
function agent(id: number, lineageId: number, genome: Genome, generation = 0, energy = 100): Agent {
  return {
    id, lineageId, parentId: generation ? lineageId : null, generation, species: 'forager', controller: 'heritable-forager',
    x: 1, y: 1, vx: 0, vy: 0, angle: 0, energy, health: 60, age: 0,
    traits: { speed: 20, perception: 100, maxEnergy: 140, maxAge: 480, genome: [...genome] },
    behavior: 'searching', targetId: null, memory: { food: null, heading: 0 }, cooldown: 0, reproductionCooldown: 0,
    distance: 0, perceived: { food: 0, allies: 0, threats: 0 }, recentActions: [],
  };
}
const record = (id: number, living: number, births = 0, maxGeneration = 0): LineageRecord => ({
  lineageId: id, founderId: id, births, deaths: 1 + births - living, living, maxGeneration, extinctAtTick: living ? null : 20,
});
const founder = (id: number, value: number) => ({ agentId: id, lineageId: id, genome: genes(value) });

function configuration() {
  const config = cloneConfig(DEFAULT_CONFIG);
  Object.assign(config.world, { width: 300, height: 300, obstacles: 0 });
  Object.assign(config.agents, { population: 4, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0, metabolism: 0, reproductionThreshold: 50 });
  Object.assign(config.simulation, { maxPopulation: 30, decisionInterval: 1 });
  config.resources.count = 0;
  config.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
  return config;
}

describe('lineage research summaries', () => {
  it('measures living means, founder shift, population share and lifetime counters exactly', () => {
    const records = [record(1, 2, 3, 3), record(2, 1), record(3, 0, 4, 2)];
    const agents = [agent(8, 1, genes(1), 3, 120), agent(2, 2, genes(0.5)), agent(5, 1, genes(0), 1, 40)];
    const other = { ...agent(10, 10, genes(0)), controller: 'forager' };
    const summaries = buildLineageSummaries([...agents, other], records, [founder(1, 0.25), founder(2, 0.5), founder(3, 0.75)]);
    expect(summaries.map(item => item.lineageId)).toEqual([1, 2, 3]);
    expect(summaries[0]).toEqual({
      ...records[0], founderGenome: genes(0.25), meanGenome: genes(0.5), representativeAgentId: 5,
      meanEnergy: 80, meanGeneration: 2, genomeShift: 0.25, share: 2 / 3,
    });
    expect(summaries[1]).toMatchObject({ genomeShift: 0, share: 1 / 3 });
    expect(summaries[2]).toEqual({
      ...records[2], founderGenome: genes(0.75), meanGenome: null, representativeAgentId: null,
      meanEnergy: null, meanGeneration: null, genomeShift: null, share: 0,
    });
  });

  it('uses births then lineage ID for ties and gives extinct populations no living means', () => {
    const records = [record(3, 0, 1, 1), record(2, 0, 3, 2), record(1, 0, 3, 2)];
    const summaries = buildLineageSummaries([], records, [founder(3, 0), founder(2, 0.5), founder(1, 1)]);
    expect(summaries.map(item => item.lineageId)).toEqual([1, 2, 3]);
    expect(summaries.every(item => item.meanGenome === null && item.genomeShift === null && item.share === 0)).toBe(true);
    expect(buildLineageSummaries([], [], [])).toEqual([]);
  });

  it('is independent of input ordering and returns detached arrays without modifying input', () => {
    const agents = [agent(1, 1, genes(0.1)), agent(3, 1, genes(0.9), 1), agent(2, 1, genes(0.3), 1)];
    const records = [record(1, 3, 2, 1)], founders = [founder(1, 0.1)];
    const before = JSON.stringify({ agents, records, founders });
    const summaries = buildLineageSummaries(agents, records, founders);
    expect(buildLineageSummaries([...agents].reverse(), [...records].reverse(), [...founders].reverse())).toEqual(summaries);
    summaries[0].founderGenome[0] = 1;
    summaries[0].meanGenome![0] = 1;
    summaries[0].births = 99;
    expect(JSON.stringify({ agents, records, founders })).toBe(before);
  });

  it('rejects malformed genomes and inconsistent lineage data rather than showing false statistics', () => {
    const living = agent(1, 1, genes(0.5)), records = [record(1, 1)], founders = [founder(1, 0.5)];
    expect(() => buildLineageSummaries([{ ...living, traits: { ...living.traits, genome: [NaN] } }], records, founders)).toThrow('Genome');
    expect(() => buildLineageSummaries([living], records, [{ ...founders[0], genome: genes(Infinity) }])).toThrow('Genome');
    expect(() => buildLineageSummaries([living], [], founders)).toThrow();
    expect(() => buildLineageSummaries([], records, founders)).toThrow('living count');
    expect(() => buildLineageSummaries([living, living], records, founders)).toThrow('unique IDs');
    expect(() => buildLineageSummaries([{ ...living, lineageId: 2 }], records, founders)).toThrow('Unknown lineage');
    expect(() => buildLineageSummaries([living], [{ ...records[0], deaths: 2 }], founders)).toThrow('counters');
  });

  it('summarizes real births and extinction without changing the simulation fingerprint', () => {
    const simulation = new Simulation(configuration()), parent = simulation.agents[0];
    parent.energy = 130; parent.reproductionCooldown = 0;
    simulation.agents[1].health = 0;
    simulation.step();
    const state = simulation.geneticsState()!, hash = simulation.stateHash();
    const summaries = buildLineageSummaries(simulation.agents, state.lineages, state.founders);
    expect(summaries.reduce((sum, item) => sum + item.living, 0)).toBe(state.final.population);
    expect(summaries.reduce((sum, item) => sum + item.births, 0)).toBe(state.final.heritableBirths);
    expect(summaries.filter(item => item.meanGenome === null)).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ lineageId: parent.lineageId, living: 2, births: 1, maxGeneration: 1 });
    expect(simulation.stateHash()).toBe(hash);
  });
});

describe('freezing individual strategies', () => {
  it('exports decoded parameters as a detached valid ordinary experiment configuration', () => {
    const config = configuration(), selected = agent(12, 3, genes(0.75), 2);
    const before = JSON.stringify({ config, selected }), frozen = freezeAgentStrategy(config, selected);
    expect(frozen.controllers.forager).toEqual({ id: 'evolved-forager', parameters: genomeToParameters(genes(0.75)) });
    expect(frozen.name).toContain('Agent 12, lineage 3');
    expect(frozen.name).toContain(config.name);
    expect({ ...frozen, name: config.name, controllers: config.controllers }).toEqual(config);
    expect(parseExperiment(JSON.stringify(frozen)).config).toEqual(frozen);
    expect(validateConfig(frozen)).toEqual(frozen);
    frozen.world.width = 777;
    expect(JSON.stringify({ config, selected })).toBe(before);
  });

  it('retains provenance in the name within the configuration length limit', () => {
    const config = configuration(); config.name = 'x'.repeat(120);
    const frozen = freezeAgentStrategy(config, agent(123, 42, genes(0.5)));
    expect(frozen.name.length).toBeLessThanOrEqual(120);
    expect(frozen.name.endsWith('Agent 123, lineage 42')).toBe(true);
    expect(validateConfig(frozen)).toEqual(frozen);
  });

  it('rejects agents without a valid heritable strategy', () => {
    const config = configuration(), selected = agent(1, 1, genes(0.5));
    expect(() => freezeAgentStrategy(config, { ...selected, controller: 'forager' })).toThrow('heritable forager');
    expect(() => freezeAgentStrategy(config, { ...selected, species: 'hunter' })).toThrow('heritable forager');
    expect(() => freezeAgentStrategy(config, { ...selected, lineageId: undefined })).toThrow('lineage');
    expect(() => freezeAgentStrategy(config, { ...selected, traits: { ...selected.traits, genome: [] } })).toThrow('Genome');
  });

  it('runs an exported real individual strategy through the existing simulation deterministically', () => {
    const original = new Simulation(configuration());
    original.step(60);
    const frozen = freezeAgentStrategy(original.config, original.agents[0]);
    const first = new Simulation(frozen), second = new Simulation(parseExperiment(JSON.stringify(frozen)).config);
    first.step(120); second.step(120);
    expect(first.stateHash()).toBe(second.stateHash());
    expect(first.agents.every(item => item.controller === 'evolved-forager' && item.traits.genome === undefined)).toBe(true);
    expect(first.geneticsState()).toBeUndefined();
    expect(first.agents.every(item => [item.x, item.y, item.energy].every(Number.isFinite))).toBe(true);
  });
});
