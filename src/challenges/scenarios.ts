import { Simulation } from '../engine/Simulation';
import { cellAt, type Biome } from '../engine/Terrain';
import { livingWorldConfig } from '../experiments/livingWorld';
import { createChallenge, type ChallengeDefinition } from './Challenge';

export type ScenarioKey = 'meadow-refuge' | 'lean-season' | 'open-shore';

export interface ScenarioCard {
  key: ScenarioKey;
  title: string;
  description: string;
  biome: Biome;
  seed: number;
}

export const CURATED_SCENARIOS: readonly ScenarioCard[] = [
  { key: 'meadow-refuge', title: 'Meadow refuge', description: 'A meadow has lost its food plants. Give the remaining grazers a fresh food patch.', biome: 'meadow', seed: 24 },
  { key: 'lean-season', title: 'The lean season', description: 'Ten forager families face a dry spell. Spend a limited reserve to carry three families into recovery.', biome: 'drylands', seed: 0 },
  { key: 'open-shore', title: 'Open shore', description: 'Turn deep water into shallow footing while several species still share the wetland.', biome: 'wetlands', seed: 11 },
];

export function scenarioCard(key: string): ScenarioCard {
  const card = CURATED_SCENARIOS.find(item => item.key === key);
  if (!card) throw new Error('Choose meadow-refuge, lean-season or open-shore.');
  return card;
}

/** One generation attempt per explicit seed. Only a chosen card generates a checkpoint. */
export function createScenario(key: ScenarioKey, variantSeed?: number): ChallengeDefinition {
  const card = scenarioCard(key), seed = variantSeed ?? card.seed;
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffff_ffff) throw new Error('Variant seed must be an integer from 0 to 4294967295.');
  const title = variantSeed === undefined ? card.title : card.title + ' · seed ' + seed;
  const c = livingWorldConfig(card.biome, seed, 'seasonal', 'family-grove');
  const variation = variantSeed === undefined ? 0 : seed % 4;
  Object.assign(c.world, { width: key === 'lean-season' ? 336 : 432, height: key === 'lean-season' ? 240 : 288, obstacles: 1 + variation });
  Object.assign(c.simulation, { maxPopulation: 40, historyLimit: 64 });
  if (key === 'meadow-refuge') {
    Object.assign(c.agents, { population: 6 + variation, hunterRatio: 0, cooperativeRatio: .2, randomRatio: 0 });
    Object.assign(c.resources, { count: 4 + variation, capacity: 60, regeneration: .4 });
    const sim = new Simulation(c);
    sim.step(24);
    const terrain = sim.world.terrain!;
    const occupied = Array.from(new Set(sim.world.food.map(f => cellAt(terrain, f.x, f.y))));
    sim.applyHabitat({ tool: 'remove-plant', cells: occupied });
    return createChallenge(sim.checkpoint(), { title, description: 'No food plants remain. Plant one patch on clear ground near a grazer, then run the world. Each planted cell adds a full food reserve. Keep at least 12 food energy available for eight consecutive ticks.',
      budget: 4, duration: 75, completion: 'immediate', requiredPhase: 'any', costs: { plant: 2 },
      objectives: [{ metric: 'foodEnergy', min: 12, holdTicks: 8 }] });
  }
  if (key === 'lean-season') {
    Object.assign(c.agents, { population: 10 + variation, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0, metabolism: 4, reproductionThreshold: 135 });
    Object.assign(c.resources, { count: 10 + variation * 2, capacity: 12, regeneration: .2 });
    c.simulation.fixedDeltaTime = .1;
    const sim = new Simulation(c);
    sim.step(135);
    const families = new Set(sim.agents.map(a => a.lineageId)).size;
    if (families < 3) throw new Error('This dryland seed has fewer than three families left at the starting tick. Choose another seed.');
    return createChallenge(sim.checkpoint(), { title, description: 'Scarcity has begun. Preserve three families already here through the recovery deadline. Raise base food regrowth toward 10 for the whole habitat, or use two smaller planting grants. Seasonal and regional pressure still apply.',
      budget: 5, duration: 120, completion: 'deadline', requiredPhase: 'recovery', costs: { regeneration: 5, plant: 2 },
      objectives: [{ metric: 'originalFamilies', min: 3, holdTicks: 30 }] });
  }
  Object.assign(c.agents, { population: 18 + variation, hunterRatio: .12, cooperativeRatio: .24, randomRatio: .1 });
  c.resources.count = 18 + variation * 3;
  const sim = new Simulation(c);
  sim.step(36);
  return createChallenge(sim.checkpoint(), { title, description: 'Widen a shoal along the bank. Use Shallow crossing on two cells that were deep water at the start. Hold the new shallows and at least three living species for twelve ticks. An extra plant is optional.',
    budget: 4, duration: 90, completion: 'immediate', requiredPhase: 'any', costs: { crossing: 1, plant: 2 },
    objectives: [{ metric: 'restoredCrossings', min: 2, holdTicks: 12 }, { metric: 'speciesDiversity', min: 3, holdTicks: 12 }] });
}
