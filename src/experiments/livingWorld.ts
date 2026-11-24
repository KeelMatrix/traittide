import type { EnvironmentMode } from '../engine/Environment';
import type { Biome } from '../engine/Terrain';
import type { ExperimentConfig } from '../engine/types';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';
import { cloneConfig, DEFAULT_CONFIG, validateConfig } from './config';

export const BIOME_NAMES: Record<Biome, string> = {
  meadow: 'Meadow', drylands: 'Drylands', wetlands: 'Wetlands',
};

export type CommunityPreset = 'mixed' | 'family-grove';
export function communityPreset(value: unknown): CommunityPreset {
  if (value === 'mixed' || value === 'family-grove') return value;
  throw new Error('Community must be mixed or family-grove.');
}

/** A compact ordinary experiment; its complete recipe can be replayed headlessly. */
export function livingWorldConfig(biome: Biome, seed: number, mode: EnvironmentMode = 'seasonal', community: CommunityPreset = 'mixed'): ExperimentConfig {
  const config = cloneConfig(DEFAULT_CONFIG);
  config.version = 2;
  config.environment = mode;
  config.name = BIOME_NAMES[biome];
  config.seed = seed;
  config.world = { width: 960, height: 576, obstacles: 6, habitat: { version: 1, biome } };
  config.agents = { ...config.agents, population: 54, hunterRatio: 0.10, cooperativeRatio: 0.28, randomRatio: 0.06 };
  config.resources.count = 64;
  config.simulation.maxPopulation = 216;
  config.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
  if (community === 'family-grove') {
    config.name += ' family grove';
    Object.assign(config.agents, { population: 30, hunterRatio: .035, cooperativeRatio: .2, randomRatio: .05,
      reproductionThreshold: 95, metabolism: .6, maxAge: 120 });
    config.resources.regeneration = .9;
    config.simulation.maxPopulation = 120;
  }
  return validateConfig(config);
}
