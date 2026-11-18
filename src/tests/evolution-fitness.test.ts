import { describe, expect, it } from 'vitest';
import { Simulation } from '../engine/Simulation';
import type { ExperimentConfig } from '../engine/types';
import { cloneConfig, DEFAULT_CONFIG } from '../experiments/config';
import { evaluateStrategy, sustainableForagerFitness, type ForagerMeasurements } from '../evolution/Evaluation';

function smallConfig(): ExperimentConfig {
  const config = cloneConfig(DEFAULT_CONFIG);
  config.world = { width: 150, height: 100, obstacles: 0 };
  Object.assign(config.simulation, { fixedDeltaTime: 0.1, decisionInterval: 1, sampleInterval: 10, historyLimit: 2, maxPopulation: 80 });
  Object.assign(config.agents, { population: 12, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0, speed: 10, metabolism: 0.8, maxAge: 1000 });
  config.resources = { count: 40, capacity: 40, regeneration: 0.5 };
  return config;
}

function measurements(overrides: Partial<ForagerMeasurements> = {}): ForagerMeasurements {
  return {
    initialForagers: 10, finalForagers: 10, births: 0, deaths: 0, starvation: 0, predation: 0, oldAge: 0,
    survivingOffspring: 0, lateMeanPopulation: 10, initialCohortSurvivalFraction: 1,
    finalTotalEnergy: 1400, finalEnergyReserveRatio: 1, ...overrides,
  };
}

describe('sustainable forager fitness', () => {
  it('matches the documented weighted fixture', () => {
    expect(sustainableForagerFitness.evaluate(measurements())).toBe(95);
    expect(sustainableForagerFitness.evaluate(measurements({
      finalForagers: 5, lateMeanPopulation: 8, initialCohortSurvivalFraction: 0.75,
      finalTotalEnergy: 700, finalEnergyReserveRatio: 0.5, births: 2, deaths: 7, starvation: 3,
      predation: 4, survivingOffspring: 2,
    }))).toBe(35);
  });

  it('caps growth and energy rewards instead of rewarding an arbitrary population explosion', () => {
    const capped = measurements({ finalForagers: 20, births: 10, survivingOffspring: 10, lateMeanPopulation: 20, finalTotalEnergy: 2800, finalEnergyReserveRatio: 2 });
    const explosion = measurements({ finalForagers: 1000, births: 990, survivingOffspring: 990, lateMeanPopulation: 1000, finalTotalEnergy: 140000, finalEnergyReserveRatio: 100 });
    expect(sustainableForagerFitness.evaluate(capped)).toBe(135);
    expect(sustainableForagerFitness.evaluate(explosion)).toBe(135);
  });

  it('penalizes extinction and does not reward dead offspring', () => {
    const extinct = measurements({ finalForagers: 0, deaths: 10, starvation: 10, lateMeanPopulation: 0, initialCohortSurvivalFraction: 0, finalTotalEnergy: 0, finalEnergyReserveRatio: 0 });
    expect(sustainableForagerFitness.evaluate(extinct)).toBe(-165);
    expect(sustainableForagerFitness.evaluate({ ...extinct, births: 90, deaths: 100, starvation: 100 })).toBe(-165);
  });

  it.each([NaN, Infinity, -Infinity, -1])('rejects invalid measurements (%s)', value => {
    expect(() => sustainableForagerFitness.evaluate(measurements({ finalTotalEnergy: value }))).toThrow();
  });
});

describe('streamed actual simulation evaluation', () => {
  it('matches the engine state and lifetime counters, with bounded engine history', () => {
    const config = smallConfig();
    config.agents.reproductionThreshold = 70;
    const simulation = new Simulation(config);
    const initialAgents = [...simulation.agents];
    simulation.step(250);
    const evaluated = evaluateStrategy(config, 250);
    expect(evaluated.stateHash).toBe(simulation.stateHash());
    expect(evaluated.metrics.initialForagers).toBe(12);
    expect(evaluated.metrics.finalForagers).toBe(simulation.agents.length);
    expect(evaluated.metrics.births).toBeGreaterThan(0);
    expect(evaluated.metrics.births).toBe(simulation.counters.births);
    expect(evaluated.metrics.deaths).toBe(simulation.counters.deaths);
    expect(evaluated.metrics.starvation).toBe(simulation.counters.starvation);
    expect(evaluated.metrics.predation).toBe(simulation.counters.predation);
    expect(evaluated.metrics.oldAge).toBe(simulation.counters.oldAge);
    expect(evaluated.metrics.finalTotalEnergy).toBe(simulation.agents.reduce((sum, agent) => sum + agent.energy, 0));
    expect(evaluated.metrics.survivingOffspring).toBe(simulation.agents.filter(agent => agent.parentId !== null).length);
    expect(evaluated.metrics.initialCohortSurvivalFraction).toBeCloseTo(initialAgents.reduce((sum, agent) => sum + agent.age, 0) / (12 * 25), 12);
    expect(simulation.history).toHaveLength(2);
    expect(evaluated.score).toBe(sustainableForagerFitness.evaluate(evaluated.metrics));
  });

  it('measures only foragers in a mixed ecosystem', () => {
    const config = smallConfig();
    Object.assign(config.agents, { population: 20, hunterRatio: 0.2, cooperativeRatio: 0.3, randomRatio: 0.1 });
    const simulation = new Simulation(config);
    let latePopulationTotal = 0;
    for (let tick = 1; tick <= 100; tick++) {
      simulation.step();
      if (tick > 50) latePopulationTotal += simulation.agents.filter(agent => agent.species === 'forager').length;
    }
    const evaluated = evaluateStrategy(config, 100);
    expect(evaluated.metrics.initialForagers).toBe(8);
    expect(evaluated.metrics.finalForagers).toBe(simulation.metrics().species.forager);
    expect(evaluated.metrics.lateMeanPopulation).toBe(latePopulationTotal / 50);
    expect(evaluated.metrics.finalForagers).toBe(evaluated.metrics.initialForagers + evaluated.metrics.births - evaluated.metrics.deaths);
    expect(evaluated.metrics.deaths).toBe(evaluated.metrics.starvation + evaluated.metrics.predation + evaluated.metrics.oldAge);
    expect(evaluated.stateHash).toBe(simulation.stateHash());
  });

  it('observes actual starvation and extinction without changing engine state', () => {
    const config = smallConfig();
    config.resources.count = 0;
    Object.assign(config.agents, { metabolism: 10, speed: 1, reproductionThreshold: 200 });
    const evaluated = evaluateStrategy(config, 120);
    expect(evaluated.metrics.finalForagers).toBe(0);
    expect(evaluated.metrics.starvation).toBe(12);
    expect(evaluated.metrics.deaths).toBe(12);
    expect(evaluated.metrics.births).toBe(0);
    expect(evaluated.metrics.initialCohortSurvivalFraction).toBeGreaterThan(0);
    expect(evaluated.metrics.initialCohortSurvivalFraction).toBeLessThan(1);
    expect(evaluated.score).toBeLessThan(-100);
  });

  it('classifies old-age deaths independently from starvation', () => {
    const config = smallConfig();
    config.resources.count = 0;
    Object.assign(config.agents, { metabolism: 0, speed: 1, maxAge: 5, reproductionThreshold: 200 });
    const evaluated = evaluateStrategy(config, 60);
    expect(evaluated.metrics.oldAge).toBe(12);
    expect(evaluated.metrics.starvation).toBe(0);
    expect(evaluated.metrics.predation).toBe(0);
    expect(evaluated.metrics.finalForagers).toBe(0);
  });

  it('repeats exactly and leaves the caller configuration unchanged', () => {
    const config = smallConfig(), original = cloneConfig(config);
    const first = evaluateStrategy(config, 80), second = evaluateStrategy(config, 80);
    expect(first).toEqual(second);
    expect(config).toEqual(original);
    const other = cloneConfig(config); other.seed++;
    evaluateStrategy(other, 80);
    expect(evaluateStrategy(config, 80)).toEqual(first);
  });

  it.each([0, -1, 1.5, NaN, Infinity, 10_000_001])('rejects invalid horizons (%s)', ticks => {
    expect(() => evaluateStrategy(smallConfig(), ticks)).toThrow(/ticks/);
  });

  it('rejects scenarios without initial foragers', () => {
    const config = smallConfig(); config.agents.cooperativeRatio = 1;
    expect(() => evaluateStrategy(config, 10)).toThrow(/initial forager/);
  });
});
