import { Simulation } from '../engine/Simulation';
import type { Agent, ExperimentConfig } from '../engine/types';
import type { FitnessFunction } from '../experiments/ExperimentRunner';

/** All measurements concern the forager species, including in mixed ecosystems. */
export interface ForagerMeasurements {
  initialForagers: number;
  finalForagers: number;
  births: number;
  deaths: number;
  starvation: number;
  predation: number;
  oldAge: number;
  survivingOffspring: number;
  /** Mean population at tick endpoints strictly after floor(horizon / 2). */
  lateMeanPopulation: number;
  /** Restricted mean lifetime of the initial cohort, divided by the horizon. */
  initialCohortSurvivalFraction: number;
  finalTotalEnergy: number;
  /** Final energy / (initial foragers * the engine's 140-unit forager capacity). */
  finalEnergyReserveRatio: number;
}

export interface SeedEvaluation {
  seed: number;
  ticks: number;
  score: number;
  stateHash: string;
  metrics: ForagerMeasurements;
}

/**
 * Sustainable forager fitness, version 1; maximum score 135.
 * 40 capped final-population ratio + 30 capped late-population ratio
 * + 15 restricted initial-cohort survival + 10 capped final energy reserve
 * + 5 capped surviving-offspring ratio - 25 starvation fraction
 * - 40 population-collapse fraction - 100 for complete extinction.
 * Population ratios cap at 1.5, other rewards at 1. Reproduction earns credit
 * only for offspring still alive at the horizon; births alone earn no reward.
 */
export const sustainableForagerFitness: FitnessFunction<ForagerMeasurements> = {
  name: 'sustainable-forager-v1',
  evaluate(metrics): number {
    for (const value of Object.values(metrics)) {
      if (!Number.isFinite(value) || value < 0) throw new Error('Forager fitness requires finite, nonnegative measurements.');
    }
    if (!(metrics.initialForagers > 0) || metrics.initialCohortSurvivalFraction > 1) {
      throw new Error('Forager fitness requires an initial population and a survival fraction from 0 to 1.');
    }
    const initial = metrics.initialForagers;
    const finalRatio = metrics.finalForagers / initial;
    return 40 * Math.min(finalRatio, 1.5)
      + 30 * Math.min(metrics.lateMeanPopulation / initial, 1.5)
      + 15 * metrics.initialCohortSurvivalFraction
      + 10 * Math.min(metrics.finalEnergyReserveRatio, 1)
      + 5 * Math.min(metrics.survivingOffspring / initial, 1)
      - 25 * Math.min(metrics.starvation / (initial + metrics.births), 1)
      - 40 * (1 - Math.min(finalRatio, 1))
      - (metrics.finalForagers === 0 ? 100 : 0);
  },
};

/**
 * Run the actual engine without changing config, agent state, observations, or
 * random streams. Only currently living forager references are retained. A
 * removed reference exposes its last state, so species-specific death causes
 * can be classified using the engine's predation/starvation/age precedence.
 */
export function evaluateStrategy(config: ExperimentConfig, ticks: number): SeedEvaluation {
  if (!Number.isInteger(ticks) || ticks < 1 || ticks > 10_000_000) {
    throw new Error('Evaluation ticks must be an integer from 1 to 10,000,000.');
  }
  const simulation = new Simulation(config);
  let living = new Map(simulation.agents.filter(agent => agent.species === 'forager').map(agent => [agent.id, agent]));
  const initialForagers = living.size;
  if (initialForagers === 0) throw new Error('Evolution evaluation requires at least one initial forager.');
  let births = 0, deaths = 0, starvation = 0, predation = 0, oldAge = 0;
  let initialCohortAliveTicks = 0, initialCohortAlive = initialForagers, latePopulationTotal = 0;
  const halfTick = Math.floor(ticks / 2);
  for (let tick = 1; tick <= ticks; tick++) {
    initialCohortAliveTicks += initialCohortAlive;
    simulation.step();
    const next = new Map<number, Agent>();
    for (const agent of simulation.agents) {
      if (agent.species !== 'forager') continue;
      next.set(agent.id, agent);
      if (!living.has(agent.id)) births++;
    }
    for (const [id, agent] of living) {
      if (next.has(id)) continue;
      deaths++;
      if (agent.parentId === null) initialCohortAlive--;
      if (agent.health <= 0) predation++;
      else if (agent.energy <= 0) starvation++;
      else oldAge++;
    }
    living = next;
    if (tick > halfTick) latePopulationTotal += living.size;
  }
  let finalTotalEnergy = 0, survivingOffspring = 0;
  for (const agent of living.values()) {
    finalTotalEnergy += agent.energy;
    if (agent.parentId !== null) survivingOffspring++;
  }
  const metrics: ForagerMeasurements = {
    initialForagers, finalForagers: living.size, births, deaths, starvation, predation, oldAge, survivingOffspring,
    lateMeanPopulation: latePopulationTotal / (ticks - halfTick),
    initialCohortSurvivalFraction: initialCohortAliveTicks / (initialForagers * ticks),
    finalTotalEnergy, finalEnergyReserveRatio: finalTotalEnergy / (initialForagers * 140),
  };
  return { seed: config.seed, ticks, score: sustainableForagerFitness.evaluate(metrics), stateHash: simulation.stateHash(), metrics };
}
