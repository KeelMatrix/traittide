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
  { key: 'meadow-refuge', title: 'Meadow refuge', description: 'The meadow still looks green, but its grazers have run out of food. Give them somewhere to feed.', biome: 'meadow', seed: 24 },
  { key: 'lean-season', title: 'The lean season', description: 'Food is running low across the drylands. Help the families already living here reach recovery.', biome: 'drylands', seed: 0 },
  { key: 'open-shore', title: 'Open shore', description: 'Food plants have disappeared from the eastern wetland. Make new shallows and watch for a birth.', biome: 'wetlands', seed: 11 },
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
  Object.assign(c.simulation, { fixedDeltaTime: .1, maxPopulation: 40, historyLimit: 64 });
  if (key === 'meadow-refuge') {
    Object.assign(c.agents, { population: 6 + variation, hunterRatio: 0, cooperativeRatio: .2, randomRatio: 0, metabolism: 4, reproductionThreshold: 150 });
    Object.assign(c.resources, { count: 4 + variation, capacity: 85, regeneration: .8 });
    const sim = new Simulation(c);
    sim.step(24);
    const terrain = sim.world.terrain!;
    const occupied = Array.from(new Set(sim.world.food.map(f => cellAt(terrain, f.x, f.y))));
    sim.applyHabitat({ tool: 'remove-plant', cells: occupied });
    sim.step(108);
    if (sim.agents.length < 5) throw new Error('Fewer than five creatures remain in this meadow. Choose another seed.');
    return createChallenge(sim.checkpoint(), { title, description: 'These grazers have gone without a meal. Grass and flowers are ground cover. Plant edible food where the grazers can reach it and keep the group alive.',
      budget: 4, duration: 100, completion: 'deadline', requiredPhase: 'any', costs: { plant: 2 },
      objectives: [{ metric: 'population', min: 5, holdTicks: 30 }] });
  }
  if (key === 'lean-season') {
    Object.assign(c.agents, { population: 10 + variation, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0, metabolism: 4, reproductionThreshold: 135 });
    Object.assign(c.resources, { count: 10 + variation * 2, capacity: 24, regeneration: .2 });
    const sim = new Simulation(c);
    sim.step(135);
    const families = new Set(sim.agents.map(a => a.lineageId)).size;
    if (families < 3) throw new Error('This dryland seed has fewer than three families left at the starting tick. Choose another seed.');
    return createChallenge(sim.checkpoint(), { title, description: 'The dry season is under way. Help the families already here survive until recovery. You can refill the existing plants faster or put fresh food near the families that need it.',
      budget: 5, duration: 120, completion: 'deadline', requiredPhase: 'recovery', costs: { regeneration: 5, plant: 2 },
      objectives: [{ metric: 'originalFamilies', min: 3, holdTicks: 30 }] });
  }
  Object.assign(c.agents, { population: 18 + variation, hunterRatio: .12, cooperativeRatio: .24, randomRatio: .1, metabolism: 3 });
  c.resources.count = 18 + variation * 3;
  const sim = new Simulation(c);
  sim.step(36);
  const terrain = sim.world.terrain!;
  const east = sim.world.food.filter(f => f.x >= terrain.width / 2);
  if (!east.length) throw new Error('This seed has no eastern food sites to restore. Choose another seed.');
  sim.applyHabitat({ tool: 'remove-plant', cells: [...new Set(east.map(f => cellAt(terrain, f.x, f.y)))] });
  return createChallenge(sim.checkpoint(), { title, description: 'The eastern wetland has lost its food plants. Turn deep water into shallows where creatures can walk and plants can grow. Restore some of that space and watch for a natural birth.',
    budget: 4, duration: 120, completion: 'immediate', requiredPhase: 'any', costs: { crossing: 1, plant: 2 },
    objectives: [{ metric: 'restoredCrossings', min: 2, holdTicks: 30 }, { metric: 'births', min: 1, holdTicks: 0 }] });
}
