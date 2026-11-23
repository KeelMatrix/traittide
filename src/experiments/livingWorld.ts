import type { Biome } from '../engine/Terrain';
import type { ExperimentConfig } from '../engine/types';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';
import { cloneConfig, DEFAULT_CONFIG, validateConfig } from './config';

export const BIOME_NAMES: Record<Biome, string> = {
  meadow: 'Meadow', drylands: 'Drylands', wetlands: 'Wetlands',
};

/** A compact ordinary experiment; its complete recipe can be replayed headlessly. */
export function livingWorldConfig(biome: Biome, seed: number): ExperimentConfig {
  const config = cloneConfig(DEFAULT_CONFIG);
  config.version = 2;
  config.name = BIOME_NAMES[biome];
  config.seed = seed;
  config.world = { width: 960, height: 576, obstacles: 6, habitat: { version: 1, biome } };
  config.agents = { ...config.agents, population: 54, hunterRatio: 0.10, cooperativeRatio: 0.28, randomRatio: 0.06 };
  config.resources.count = 64;
  config.simulation.maxPopulation = 216;
  config.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
  return validateConfig(config);
}
