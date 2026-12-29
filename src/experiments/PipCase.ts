import type { DeathCause } from '../analytics/Chronicle';
import type { WorldCheckpoint } from '../engine/Checkpoint';
import { Simulation } from '../engine/Simulation';
import { cellAt } from '../engine/Terrain';
import type { Agent, Food } from '../engine/types';
import { startMeadow, youngsters } from './CloverHollow';
import type { WorldView } from './personalWorld';

export interface PipAgent extends Pick<Agent, 'id' | 'species' | 'parentId' | 'x' | 'y' | 'angle' | 'energy' | 'behavior' | 'targetId'> {
  lineageId: number | null;
  perception: number;
  /** What can be sensed here. The current target can come from an earlier decision. */
  visibleFood: number[];
  /** Successful food transfers since the start of scarcity. */
  feedings: number;
}

export interface PipFrame {
  tick: number;
  agents: PipAgent[];
  food: Food[];
  survivors: number;
}

export interface PipDeath {
  tick: number;
  id: number;
  x: number;
  y: number;
  cause: DeathCause;
}

export interface PipRun {
  cell: number | null;
  patchId: number | null;
  frames: PipFrame[];
  deaths: PipDeath[];
  checkpoint: WorldCheckpoint;
  view: WorldView;
  survivors: number;
  epilogue: { tick: number; families: number[]; badgers: number; population: number };
}

export interface PipSite { cell: number; pip: boolean; clover: boolean }

function plant(sim: Simulation, cell: number) {
  if (!Number.isInteger(cell)) throw new Error('Choose a cell in the meadow.');
  // Keep the order of assignment deterministic even to the east of the fixed patch.
  sim.applyHabitat({ tool: 'plant', cells: [cell, youngsters[1].site].sort((a, b) => a - b) });
  return sim.world.food.find(f => cellAt(sim.world.terrain!, f.x, f.y) === cell)!.id;
}

/** Preview only what Pip and Clover can sense at the planting boundary.
 * No future decisions or outcomes are used to choose or describe sites. */
export function pipSites(): PipSite[] {
  const { start } = startMeadow();
  const sites: PipSite[] = [];
  for (let cell = 0; cell < start.terrain!.cells.length; cell++) {
    if (youngsters.some(child => child.site === cell)) continue;
    const sim = Simulation.restore(start);
    let patchId: number;
    try {
      patchId = plant(sim, cell);
    } catch {
      // Occupied and impassable cells are rejected by the real habitat edit.
      continue;
    }
    const sees = (id: number) => sim.observe(sim.agents.find(a => a.id === id)!).food.some(f => f.id === patchId);
    sites.push({ cell, pip: sees(8), clover: sees(youngsters[0].id) });
  }
  return sites;
}

/** Untouched for null, otherwise a single planting transaction at scarcity.
 * The replay and adoptable world end at recovery. The census is one cycle later. */
export function runPipCase(cell: number | null): PipRun {
  const { start, view } = startMeadow();
  const originals = new Set(start.agents.map(a => a.id));
  if (!start.terrain || !start.chronicle || originals.size !== 8 ||
      !start.agents.some(a => a.id === 8 && a.species === 'forager' && a.parentId === 4)) {
    throw new Error('The meadow has changed. Pip and the original eight animals could not be identified.');
  }
  const sim = Simulation.restore(start);
  const patchId = cell === null ? null : plant(sim, cell);

  const initial = new Map(start.chronicle.living.map(life => [life.origin.agentId, life.feedings]));
  const frames: PipFrame[] = [];
  // The visual event queue suppresses repeated feeding. Read the exact chronicle
  // counters only when food changed hands, independent of movement and births.
  let lastEventCount = start.counters.feedingEvents;
  const feedings = new Map<number, number>();
  for (let offset = 0; offset <= 120; offset++) {
    if (offset) sim.step();
    if (sim.counters.feedingEvents !== lastEventCount) {
      lastEventCount = sim.counters.feedingEvents;
      for (const life of sim.checkpoint().chronicle!.living) {
        const id = life.origin.agentId;
        feedings.set(id, life.feedings - (initial.get(id) ?? 0));
      }
    }
    const agents = sim.agents.map(a => ({
      id: a.id, species: a.species, parentId: a.parentId, lineageId: a.lineageId ?? null,
      x: a.x, y: a.y, angle: a.angle, energy: a.energy, behavior: a.behavior, targetId: a.targetId,
      perception: a.traits.perception, visibleFood: sim.observe(a).food.map(f => f.id),
      feedings: feedings.get(a.id) ?? 0,
    }));
    frames.push({ tick: sim.tick, agents, food: sim.world.food.map(f => ({ ...f })),
      survivors: agents.filter(a => originals.has(a.id)).length });
  }
  const checkpoint = sim.checkpoint();
  const deaths: PipDeath[] = [];
  for (const fact of checkpoint.chronicle!.recent) {
    if (fact.kind === 'death' && fact.tick > start.tick) {
      deaths.push({ tick: fact.tick, id: fact.agentId, x: fact.x, y: fact.y, cause: fact.cause });
    }
  }
  if (deaths.length !== checkpoint.counters.deaths - start.counters.deaths) {
    throw new Error('The meadow record is incomplete. The deaths could not be verified.');
  }
  const living = new Set(checkpoint.agents.map(a => a.id));
  const selectedId = living.has(8) ? 8 : view.journal.creatures.find(c => living.has(c.id))?.id ?? null;

  sim.step(360);
  const families = new Set<number>();
  for (const a of sim.agents) if (a.species === 'forager' && a.lineageId != null) families.add(a.lineageId);
  const epilogue = {
    tick: sim.tick, families: [...families].sort((a, b) => a - b),
    badgers: sim.agents.filter(a => a.species === 'cooperator').length, population: sim.agents.length,
  };
  return { cell, patchId, frames, deaths, checkpoint, view: { ...view, selectedId },
    survivors: frames.at(-1)!.survivors, epilogue };
}
