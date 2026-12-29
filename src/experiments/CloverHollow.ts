import { Simulation } from '../engine/Simulation';
import type { WorldCheckpoint } from '../engine/Checkpoint';
import type { SimulationSnapshot } from '../engine/types';
import { livingWorldConfig } from './livingWorld';
import { trackingIds, type WorldView } from './personalWorld';

// The two youngsters and their parents are actual inhabitants of this seeded
// meadow. Only the personal journal supplies their names.
export const youngsters = [
  { id: 6, name: 'Clover', species: 'forager', parent: 3, parentName: 'Fern', site: 99 },
  { id: 7, name: 'Bramble', species: 'cooperator', parent: 5, parentName: 'Moss', site: 107 },
] as const;
export const hollowChoices = ['west', 'east', 'wild', 'both'] as const;
export type HollowChoice = typeof hollowChoices[number];
export interface HollowRun {
  frames: SimulationSnapshot[];
  checkpoint: WorldCheckpoint;
  view: WorldView;
  survivors: number;
  births: number;
}
export type HollowStory = Record<HollowChoice, HollowRun>;

export function startMeadow() {
  const config = livingWorldConfig('meadow', 31, 'seasonal', 'family-grove');
  config.name = 'Clover Hollow';
  Object.assign(config.world, { width: 384, height: 240, obstacles: 2 });
  Object.assign(config.simulation, { fixedDeltaTime: .1, maxPopulation: 60, historyLimit: 120 });
  Object.assign(config.agents, { population: 5, hunterRatio: 0, cooperativeRatio: .2, randomRatio: 0,
    metabolism: 4, reproductionThreshold: 96, perception: 78 });
  Object.assign(config.resources, { count: 6, capacity: 95, regeneration: 4 });
  const sim = new Simulation(config);
  sim.step(120);
  for (const child of youngsters) {
    if (!sim.agents.some(a => a.id === child.id && a.parentId === child.parent && a.species === child.species))
      throw new Error('The meadow has changed. The two families could not be found.');
  }
  const view: WorldView = {
    journal: {
      creatures: [...youngsters.flatMap(k => [{ id: k.id, name: k.name }, { id: k.parent, name: k.parentName }]),
        { id: 8, name: 'Pip' }],
      families: [{ id: youngsters[0].parent, name: 'Fern' }],
    },
    selectedId: youngsters[0].id, selectedFamilyId: null, follow: false,
  };
  const tracking = trackingIds(view);
  sim.trackStories(tracking.creatureIds, tracking.familyIds);
  return { start: sim.checkpoint(), view };
}

/** Fixed, short branches from one tick boundary. Only a full checkpoint can
 * become a personal world. Playback frames omit the analysis and history. */
export function playHollow(): HollowStory {
  const { start, view } = startMeadow();
  function branch(cells: number[]): HollowRun {
    const sim = Simulation.restore(start);
    if (cells.length) sim.applyHabitat({ tool: 'plant', cells });
    const frames: SimulationSnapshot[] = [];
    for (let i = 0; i <= 120; i++) {
      if (i) sim.step();
      const { agents, food, tick, time, environment, metrics } = sim.snapshot();
      frames.push({ agents, food, tick, time, environment, metrics, history: [],
        terrainId: start.worldId, config: start.config, obstacles: start.obstacles });
    }
    const checkpoint = sim.checkpoint();
    const alive = new Set(checkpoint.agents.map(a => a.id));
    const selectedId = youngsters.find(k => alive.has(k.id))?.id ?? view.journal.creatures.find(c => alive.has(c.id))?.id ?? null;
    return { frames, checkpoint, view: { ...view, selectedId },
      survivors: start.agents.filter(a => alive.has(a.id)).length,
      births: checkpoint.counters.births - start.counters.births };
  }
  const [west, east] = youngsters.map(k => k.site);
  return { wild: branch([]), west: branch([west]), east: branch([east]), both: branch([west, east]) };
}
