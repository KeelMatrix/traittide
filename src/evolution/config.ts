import type { ExperimentConfig } from '../engine/types';
import { cloneConfig, presetConfig, PRESETS, validateConfig } from '../experiments/config';
import { BUILTIN_CONTROLLERS } from '../agents/controllers';

export interface EvolutionConfig {
  version: 1;
  seed: number;
  generations: number;
  population: number;
  ticks: number;
  trainingSeeds: number[];
  validationSeeds: number[];
  scenario: string;
  experiment: ExperimentConfig;
  tournamentSize: number;
  elitism: number;
  crossoverRate: number;
  mutationRate: number;
  mutationMagnitude: number;
  maxWork: number;
}

export function defaultEvolutionConfig(scenario = 'balanced'): EvolutionConfig {
  return {
    version: 1, seed: 42, generations: 5, population: 10, ticks: 900,
    trainingSeeds: [101, 202], validationSeeds: [1001, 1002, 1003],
    scenario, experiment: presetConfig(scenario), tournamentSize: 3, elitism: 2,
    crossoverRate: 0.8, mutationRate: 0.2, mutationMagnitude: 0.12, maxWork: 1_000_000,
  };
}

/** Counts simulator runs, including matched baseline and held-out validation. */
export function plannedEvaluations(c: EvolutionConfig): number {
  return c.generations * c.population * c.trainingSeeds.length + c.trainingSeeds.length + 2 * c.validationSeeds.length;
}

function numeric(value: unknown, label: string, min: number, max: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new Error(`${label} must be ${integer ? 'an integer' : 'a finite number'} from ${min} to ${max}.`);
  }
  return value;
}

function seeds(value: unknown, label: string): number[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 16) throw new Error(`${label} requires 2–16 unique seeds.`);
  const clean = value.map(v => numeric(v, label, 0, 4294967295, true));
  if (new Set(clean).size !== clean.length) throw new Error(`${label} must not contain duplicate seeds.`);
  return clean;
}

export function validateEvolutionConfig(input: unknown): EvolutionConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Evolution configuration must be an object.');
  const c = input as Record<string, unknown>;
  if (c.version !== 1) throw new Error('Unsupported evolution configuration version. Expected 1.');
  if (typeof c.scenario !== 'string' || !PRESETS.some(p => p.id === c.scenario)) throw new Error('Unknown evolution scenario.');
  const experiment = validateConfig(c.experiment);
  if (experiment.agents.population < 1 || experiment.agents.population > 500 || experiment.simulation.maxPopulation > 2000) throw new Error('Evolution supports 1–500 initial agents and a population cap of at most 2,000.');
  const a = experiment.agents;
  const initialForagers = a.population - Math.floor(a.population * a.hunterRatio) - Math.floor(a.population * a.cooperativeRatio) - Math.floor(a.population * a.randomRatio);
  if (initialForagers <= 0) throw new Error('Evolution requires at least one initial forager.');
  for (const entry of Object.values(experiment.controllers)) {
    if (!BUILTIN_CONTROLLERS.some(controller => controller.id === entry.id)) throw new Error(`Unknown controller: ${entry.id}`);
  }
  const result: EvolutionConfig = {
    version: 1, scenario: c.scenario, experiment,
    seed: numeric(c.seed, 'Evolution seed', 0, 4294967295, true),
    generations: numeric(c.generations, 'Generations', 1, 100, true),
    population: numeric(c.population, 'Candidate population', 2, 100, true),
    ticks: numeric(c.ticks, 'Evaluation ticks', 30, 18000, true),
    trainingSeeds: seeds(c.trainingSeeds, 'Training seeds'), validationSeeds: seeds(c.validationSeeds, 'Validation seeds'),
    tournamentSize: numeric(c.tournamentSize, 'Tournament size', 2, 100, true),
    elitism: numeric(c.elitism, 'Elitism', 1, 99, true),
    crossoverRate: numeric(c.crossoverRate, 'Crossover rate', 0, 1),
    mutationRate: numeric(c.mutationRate, 'Mutation rate', 0, 1),
    mutationMagnitude: numeric(c.mutationMagnitude, 'Mutation magnitude', 0, 1),
    maxWork: numeric(c.maxWork, 'Maximum work (simulation ticks)', 1, 20_000_000, true),
  };
  if (result.tournamentSize > result.population) throw new Error('Tournament size cannot exceed candidate population.');
  if (result.elitism >= result.population) throw new Error('Elitism must be smaller than candidate population.');
  if (result.trainingSeeds.some(seed => result.validationSeeds.includes(seed))) throw new Error('Training and validation seeds must be disjoint.');
  const work = plannedEvaluations(result) * result.ticks;
  if (work > result.maxWork) throw new Error(`Planned work ${work.toLocaleString('en-US')} simulation ticks exceeds --max-work ${result.maxWork.toLocaleString('en-US')}. Reduce generations, population, seeds, or ticks; explicitly raise the budget if intended.`);
  return { ...result, experiment: cloneConfig(experiment) };
}
