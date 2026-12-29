import { describe, expect, it } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { cloneConfig, DEFAULT_CONFIG } from '../experiments/config';
import { parseExperiment } from '../experiments/experimentFile';
import { runExperiment } from '../experiments/ExperimentRunner';
import { DEFAULT_GENOME, validateGenome } from '../evolution/Genome';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';

function configuration() {
  const config = cloneConfig(DEFAULT_CONFIG);
  Object.assign(config.world, { width: 300, height: 300, obstacles: 0 });
  Object.assign(config.agents, { population: 4, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0, metabolism: 0, reproductionThreshold: 50 });
  Object.assign(config.simulation, { decisionInterval: 1, sampleInterval: 2, historyLimit: 3, maxPopulation: 30 });
  config.resources.count = 0;
  config.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
  return config;
}

describe('heritable engine lifecycle', () => {
  it('initializes independent founder genomes without altering ecological initialization', () => {
    const config = configuration(), hereditary = new Simulation(config);
    const plainConfig = cloneConfig(config); plainConfig.controllers.forager = { id: 'forager', parameters: {} };
    const plain = new Simulation(plainConfig);
    expect(hereditary.random.state).toBe(plain.random.state);
    expect(hereditary.world.food).toEqual(plain.world.food);
    expect(hereditary.world.obstacles).toEqual(plain.world.obstacles);
    for (let i = 0; i < hereditary.agents.length; i++) {
      const { lineageId, controller: _controller, traits, ...rest } = hereditary.agents[i];
      const { controller: _plainController, traits: plainTraits, ...plainRest } = plain.agents[i];
      expect(rest).toEqual(plainRest);
      const { genome, ...baseTraits } = traits;
      expect(baseTraits).toEqual(plainTraits);
      expect(validateGenome(genome)).toEqual(genome);
      expect(lineageId).toBe(hereditary.agents[i].id);
    }
    expect(new Set(hereditary.agents.map(a => JSON.stringify(a.traits.genome))).size).toBe(4);
    expect(new Simulation(config).geneticsState()).toEqual(hereditary.geneticsState());
    config.controllers.forager.parameters.founderSpread = 0;
    const isogenic = new Simulation(config);
    expect(isogenic.agents.every(a => JSON.stringify(a.traits.genome) === JSON.stringify(DEFAULT_GENOME))).toBe(true);
    expect(isogenic.agents[0].traits.genome).not.toBe(isogenic.agents[1].traits.genome);
  });

  it('copies and mutates only at birth, retains ancestry, and preserves reproduction energy accounting', () => {
    const config = configuration(); config.agents.population = 1;
    Object.assign(config.controllers.forager.parameters, { founderSpread: 0, mutationRate: 1, mutationMagnitude: 0.5 });
    const simulation = new Simulation(config), parent = simulation.agents[0];
    const original = [...parent.traits.genome!];
    parent.energy = 130; parent.reproductionCooldown = 0;
    simulation.step();
    const child = simulation.agents.find(a => a.parentId === parent.id)!;
    expect(child).toBeDefined();
    expect(parent.energy + child.energy).toBeCloseTo(122, 12);
    expect(parent.energy).toBeCloseTo(67.1, 12);
    expect(child.energy).toBeCloseTo(54.9, 12);
    expect(parent.traits.genome).toEqual(original);
    expect(child.traits.genome).not.toEqual(original);
    expect(child.traits.genome).not.toBe(parent.traits.genome);
    expect(validateGenome(child.traits.genome)).toEqual(child.traits.genome);
    expect(child.lineageId).toBe(parent.id); expect(child.generation).toBe(1);
    const firstChildGenome = [...child.traits.genome!];
    child.energy = 130; child.reproductionCooldown = 0;
    simulation.step();
    const grandchild = simulation.agents.find(a => a.parentId === child.id)!;
    expect(grandchild).toBeDefined();
    expect(grandchild.lineageId).toBe(parent.id); expect(grandchild.generation).toBe(2);
    expect(child.traits.genome).toEqual(firstChildGenome);
    expect(simulation.geneticsState()!.final).toMatchObject({ heritableBirths: 2, mutatedOffspring: 2, maxGeneration: 2, livingLineages: 1 });
  });

  it('zero mutation preserves the genome and RNG even through reproduction', () => {
    const config = configuration(); config.agents.population = 1; config.controllers.forager.parameters.mutationRate = 0;
    const simulation = new Simulation(config), parent = simulation.agents[0], randomState = simulation.geneticsRandom!.state;
    parent.energy = 130; parent.reproductionCooldown = 0;
    simulation.step();
    expect(simulation.agents).toHaveLength(2);
    const child = simulation.agents[1];
    expect(child.traits.genome).toEqual(parent.traits.genome);
    expect(child.traits.genome).not.toBe(parent.traits.genome);
    expect(simulation.geneticsRandom!.state).toBe(randomState);
    expect(simulation.geneticsState()!.final.mutatedOffspring).toBe(0);
  });

  it('samples only living agents and retains bounded history and extinct lineage counters', () => {
    const config = configuration(), simulation = new Simulation(config), survivor = simulation.agents[3];
    simulation.agents.slice(0, 3).forEach(a => { a.health = 0; });
    simulation.step(10);
    const state = simulation.geneticsState()!;
    expect(state.history.map(m => m.tick)).toEqual([6, 8, 10]);
    expect(state.final).toMatchObject({ population: 1, livingLineages: 1, extinctLineages: 3, heritableDeaths: 3, diversity: 0 });
    expect(state.final.meanGenes).toEqual(survivor.traits.genome);
    expect(state.lineages.filter(l => l.extinctAtTick === 1)).toHaveLength(3);
    expect(state.livingAgents.map(a => a.agentId)).toEqual([survivor.id]);
    state.livingAgents[0].genome[0] = -10;
    state.lineages[0].births = 100;
    expect(simulation.geneticsState()!.livingAgents[0].genome[0]).toBeGreaterThanOrEqual(0);
    expect(simulation.geneticsState()!.lineages[0].births).toBe(0);
  });

  it('fingerprints genetics RNG state and reproduces long finite runs and imported results', () => {
    const config = configuration(); config.resources.count = 60;
    config.resources.regeneration = 1; config.agents.metabolism = 0.5;
    const first = new Simulation(config), second = new Simulation(config);
    first.step(6000); second.step(6000);
    expect(first.stateHash()).toBe(second.stateHash());
    expect(first.geneticsState()).toEqual(second.geneticsState());
    const result = first.result('2026-11-17T00:00:00.000Z');
    expect(parseExperiment(JSON.stringify(result)).result).toEqual(result);
    expect(runExperiment(parseExperiment(JSON.stringify(config)).config, 6000).stateHash).toBe(result.stateHash);
    const hash = first.stateHash(); first.geneticsRandom!.next(); expect(first.stateHash()).not.toBe(hash);
    for (const agent of second.agents) {
      expect([agent.energy, agent.x, agent.y, agent.age, ...agent.traits.genome!].every(Number.isFinite)).toBe(true);
    }
    expect(second.geneticsState()!.final.maxGeneration).toBeGreaterThan(1);
    const malformed = structuredClone(result); delete malformed.genetics;
    expect(() => parseExperiment(JSON.stringify(malformed))).toThrow();
    const plain = new Simulation(DEFAULT_CONFIG).result(); plain.genetics = result.genetics;
    expect(() => parseExperiment(JSON.stringify(plain))).toThrow('heritable-forager');
  }, 20000);
});
