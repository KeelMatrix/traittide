import { environmentMode } from '../engine/Environment';
import { SPECIES, type ExperimentConfig, type LiveParameters, type Species } from '../engine/types';
import { validateEvolvedParameters } from '../evolution/Genome';
import { validateGeneticsParameters } from '../evolution/HereditaryGenetics';
import { BIOMES, validateHabitat, type Biome } from '../engine/Terrain';

export const DEFAULT_CONFIG: ExperimentConfig = {
  version: 1, name: 'Balanced ecosystem', seed: 42,
  world: { width: 2000, height: 800, obstacles: 12 },
  simulation: { fixedDeltaTime: 1 / 30, decisionInterval: 5, sampleInterval: 30, historyLimit: 600, maxPopulation: 2000 },
  agents: { population: 240, hunterRatio: 0.1, cooperativeRatio: 0.3, randomRatio: 0.05, speed: 34, perception: 100, metabolism: 0.8, reproductionThreshold: 115, maxAge: 480, predatorEfficiency: 0.25 },
  resources: { count: 480, capacity: 28, regeneration: 0.55 },
  controllers: {
    forager: { id: 'forager', parameters: {} }, cooperator: { id: 'cooperative', parameters: { shareThreshold: 100 } },
    hunter: { id: 'hunter', parameters: {} }, random: { id: 'random', parameters: {} },
  },
};
export const cloneConfig = (c: ExperimentConfig): ExperimentConfig => JSON.parse(JSON.stringify(c)) as ExperimentConfig;

/** Allocate integer cohorts in spawn order. Foragers receive the rounding remainder. */
export function initialSpeciesCounts(agents: ExperimentConfig['agents']): Record<Species, number> {
  const { population } = agents;
  const hunter = Math.floor(population * agents.hunterRatio);
  const cooperator = Math.floor(population * agents.cooperativeRatio);
  const random = Math.floor(population * agents.randomRatio);
  return { forager: population - hunter - cooperator - random, cooperator, hunter, random };
}
export const PRESETS = [
  { id: 'balanced', name: 'Balanced ecosystem', subtitle: 'A living system in delicate balance', description: 'Foragers seek renewable food; hunters pursue prey. Local rules create population pressure.', change: {} },
  { id: 'scarcity', name: 'Resource scarcity', subtitle: 'When every resource matters', description: 'Sparse, slow-growing food puts individual and cooperative survival under pressure.', change: { resources: { count: 160, regeneration: 0.22 }, agents: { hunterRatio: 0.06 } } },
  { id: 'predators', name: 'Predator explosion', subtitle: 'A world under pressure', description: 'A large, efficient hunter population tests how quickly prey depletion changes the ecosystem.', change: { agents: { hunterRatio: 0.32, cooperativeRatio: 0.25, predatorEfficiency: 0.85 }, resources: { count: 360 } } },
  { id: 'cooperation', name: 'Cooperation experiment', subtitle: 'Shared resources. Different outcomes.', description: 'Equal initial individual and cooperative foragers, no hunters or random agents. Sharing is a fixed policy, not learned.', change: { agents: { hunterRatio: 0, cooperativeRatio: 0.5, randomRatio: 0 }, resources: { count: 200, regeneration: 0.25 } } },
] as const;
export function presetConfig(id: string, seed = 42): ExperimentConfig {
  const preset = PRESETS.find(p => p.id === id);
  if (!preset) throw new Error(`Unknown scenario: ${id}`);
  const c = cloneConfig(DEFAULT_CONFIG); c.name = preset.name; c.seed = seed;
  const change = preset.change as { agents?: Partial<ExperimentConfig['agents']>; resources?: Partial<ExperimentConfig['resources']> };
  Object.assign(c.agents, change.agents); Object.assign(c.resources, change.resources);
  return c;
}
function record(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} must be an object.`);
  return value as Record<string, unknown>;
}
function number(value: unknown, name: string, min: number, max: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new Error(`${name} must be ${integer ? 'an integer' : 'a number'} from ${min} to ${max}.`);
  return value;
}
/** Parse and construct a fresh, validated configuration; never trust imported JSON casts. */
export function validateConfig(input: unknown): ExperimentConfig {
  const c = record(input, 'Configuration');
  if (c.version !== 1 && c.version !== 2) throw new Error('Unsupported configuration version. Use version 1 for classic worlds or version 2 for generated habitats.');
  if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 120) throw new Error('Experiment name must contain 1–120 characters.');
  const w = record(c.world, 'world'), s = record(c.simulation, 'simulation'), a = record(c.agents, 'agents'), r = record(c.resources, 'resources'), controllers = record(c.controllers, 'controllers');
  if (c.version === 1 && w.habitat !== undefined) throw new Error('Generated habitat recipes require configuration version 2.');
  if (c.version === 2 && w.habitat === undefined) throw new Error('Configuration version 2 requires a habitat recipe.');
  const result: ExperimentConfig = {
    version: c.version, name: c.name, seed: number(c.seed, 'seed', 0, 4294967295, true),
    world: { width: number(w.width, 'world.width', 100, 10000), height: number(w.height, 'world.height', 100, 10000), obstacles: number(w.obstacles, 'world.obstacles', 0, 200, true) },
    simulation: { fixedDeltaTime: number(s.fixedDeltaTime, 'fixedDeltaTime', 0.01, 0.1), decisionInterval: number(s.decisionInterval, 'decisionInterval', 1, 30, true), sampleInterval: number(s.sampleInterval, 'sampleInterval', 1, 3000, true), historyLimit: number(s.historyLimit, 'historyLimit', 2, 5000, true), maxPopulation: number(s.maxPopulation, 'maxPopulation', 1, 10000, true) },
    agents: { population: number(a.population, 'population', 0, 10000, true), hunterRatio: number(a.hunterRatio, 'hunterRatio', 0, 1), cooperativeRatio: number(a.cooperativeRatio, 'cooperativeRatio', 0, 1), randomRatio: number(a.randomRatio, 'randomRatio', 0, 1), speed: number(a.speed, 'speed', 1, 150), perception: number(a.perception, 'perception', 10, 400), metabolism: number(a.metabolism, 'metabolism', 0, 10), reproductionThreshold: number(a.reproductionThreshold, 'reproductionThreshold', 50, 200), maxAge: number(a.maxAge, 'maxAge', 5, 10000), predatorEfficiency: number(a.predatorEfficiency, 'predatorEfficiency', 0, 2) },
    resources: { count: number(r.count, 'resources.count', 0, 5000, true), capacity: number(r.capacity, 'resources.capacity', 1, 200), regeneration: number(r.regeneration, 'resources.regeneration', 0, 10) },
    controllers: {} as ExperimentConfig['controllers'],
  };
  if (c.environment !== undefined && environmentMode(c.environment) === 'seasonal') result.environment = 'seasonal';
  if (w.habitat !== undefined) {
    const habitat = record(w.habitat, 'world.habitat');
    if (Object.keys(habitat).some(k => k !== 'biome' && k !== 'version')) throw new Error('Unknown habitat generator setting.');
    if (habitat.version !== 1 || !BIOMES.includes(habitat.biome as Biome)) throw new Error('Unsupported habitat generator version or biome.');
    result.world.habitat = { version: 1, biome: habitat.biome as Biome };
    validateHabitat(result);
  }
  if (result.agents.population > result.simulation.maxPopulation) throw new Error('Initial population exceeds population cap.');
  if (result.agents.hunterRatio + result.agents.cooperativeRatio + result.agents.randomRatio > 1 + 1e-10) throw new Error('Species ratios must add up to 100% or less.');
  for (const species of SPECIES) {
    const entry = record(controllers[species], `controllers.${species}`);
    if (typeof entry.id !== 'string' || !entry.id || entry.id.length > 80) throw new Error(`Invalid controller for ${species}.`);
    const parameters = record(entry.parameters, `controllers.${species}.parameters`);
    const clean: Record<string, number> = {};
    for (const [key, value] of Object.entries(parameters)) { if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(key) || ['constructor', 'prototype', '__proto__'].includes(key)) throw new Error('Invalid controller parameter name.'); clean[key] = number(value, key, -1e6, 1e6); }
    if (entry.id === 'heritable-forager' && species !== 'forager') throw new Error('heritable-forager is supported only for the forager species.');
    result.controllers[species] = { id: entry.id, parameters: entry.id === 'evolved-forager' ? validateEvolvedParameters(clean) : entry.id === 'heritable-forager' ? { ...validateGeneticsParameters(clean) } : clean };
  }
  return result;
}
export function validateLive(input: unknown): LiveParameters {
  const p = record(input, 'Live parameters'), result: LiveParameters = {};
  for (const key of Object.keys(p)) {
    if (key !== 'regeneration' && key !== 'metabolism' && key !== 'predatorEfficiency') throw new Error(`Unsupported live parameter: ${key}`);
    result[key] = number(p[key], key, 0, key === 'predatorEfficiency' ? 2 : 10);
  }
  return result;
}
