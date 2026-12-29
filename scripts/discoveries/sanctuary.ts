import { isDeepStrictEqual } from 'node:util';
import { Simulation } from '../../src/engine/Simulation';
import { cellAt } from '../../src/engine/Terrain';
import type { ExperimentConfig } from '../../src/engine/types';
import { startMeadow } from '../../src/experiments/CloverHollow';
import { address, parseAddress } from '../../src/experiments/pipAddress';

const census = 120;
const starts = Array.from({ length: 8 }, (_, i) => i);

function hunter(sim: Simulation) {
  return sim.agents.find(a => a.species === 'hunter')!;
}

// A pulse covers exactly one movement and attack phase. Editing the habitat
// leaves cached actions intact, even when protection is immediately removed.
function step(sim: Simulation, pulseCell?: number) {
  if (pulseCell !== undefined) sim.applyHabitat({ tool: 'sanctuary', cells: [pulseCell] });
  const openingPrey = sim.tick === 0 ? sim.observe(hunter(sim)).prey.map(a => a.id) : undefined;
  sim.step();
  if (pulseCell !== undefined) sim.applyHabitat({ tool: 'erase-sanctuary', cells: [pulseCell] });
  return openingPrey;
}

function victims(sim: Simulation, founders: number[]) {
  sim.step(census - sim.tick);
  if (sim.counters.deaths !== sim.counters.predation) throw new Error('A death was unrelated to hunting.');
  return founders.filter(id => !sim.agents.some(a => a.id === id));
}

interface SeedRow {
  seed: number;
  site: string;
  prey: number;
  openingHit: boolean;
  openingRandomMatched: boolean;
  control: number[];
  permanent: number[];
  pulses: number[][];
}

function seedPanel(config: ExperimentConfig, founders: number[]) {
  const excluded: number[] = [];
  const rows: SeedRow[] = [];
  const occupied = starts.map(() => 0);
  for (let seed = 1; seed <= 128; seed++) {
    const create = () => new Simulation({ ...config, seed });
    const baseline = create();
    const prey = baseline.observe(hunter(baseline)).prey[0];
    if (!prey) { excluded.push(seed); continue; }
    // Select once before any step, without looking ahead to the first kill.
    const cell = cellAt(baseline.world.terrain!, prey.x, prey.y);
    const permanent = create();
    permanent.applyHabitat({ tool: 'sanctuary', cells: [cell] });
    // Compare only the control and the opening pulse at tick 1. A hit on
    // any animal by the single hunter starts its attack cooldown.
    const opening = create();
    baseline.step();
    step(opening, cell);
    const openingHit = hunter(baseline).cooldown > 0 || hunter(opening).cooldown > 0;
    const openingRandomMatched = baseline.random.state === opening.random.state;
    occupied[0]++;
    const pulses = [victims(opening, founders)];
    for (const start of starts.slice(1)) {
      const sim = create();
      sim.step(start);
      const target = sim.agents.find(a => a.id === prey.id);
      if (target && cellAt(sim.world.terrain!, target.x, target.y) === cell) occupied[start]++;
      step(sim, cell);
      pulses.push(victims(sim, founders));
    }
    rows.push({ seed, site: address(cell), prey: prey.id, openingHit, openingRandomMatched,
      control: victims(baseline, founders), permanent: victims(permanent, founders), pulses });
  }
  function summarize(select: (row: SeedRow) => number[]) {
    let fewer = 0, more = 0, sameCountDifferentVictims = 0;
    for (const row of rows) {
      const treated = select(row);
      if (treated.length < row.control.length) fewer++;
      else if (treated.length > row.control.length) more++;
      else if (!isDeepStrictEqual(treated, row.control)) sameCountDifferentVictims++;
    }
    return { fewer, more, sameCountDifferentVictims, changed: fewer + more + sameCountDifferentVictims };
  }
  const pulses = starts.map(start => ({ start, occupied: occupied[start], ...summarize(row => row.pulses[start]) }));
  return { excluded, pulses, permanent: summarize(row => row.permanent), rows };
}

function trace(config: ExperimentConfig, cell: number) {
  function branch() {
    const sim = new Simulation(config);
    const targets: { tick: number; id: number | null }[] = [];
    const hits: { tick: number; id: number; site: string; fatal: boolean }[] = [];
    const record = { openingPrey: [] as number[], targets, hits, firstRandomDifference: null as number | null,
      matchesControl: true, matchesPermanent: true };
    return { sim, record };
  }
  const control = branch(), permanent = branch(), pulses = [branch(), branch(), branch()];
  permanent.sim.applyHabitat({ tool: 'sanctuary', cells: [cell] });
  const branches = [control, permanent, ...pulses];
  for (let tick = 0; tick < 2 * census; tick++) {
    for (const arm of branches) {
      const { sim, record } = arm;
      const predator = hunter(sim);
      const before = sim.agents.map(agent => ({ agent, health: agent.health }));
      const openingPrey = step(sim, arm === pulses[tick] ? cell : undefined);
      if (openingPrey) record.openingPrey = openingPrey;
      if (predator.targetId !== record.targets.at(-1)?.id) record.targets.push({ tick: sim.tick, id: predator.targetId });
      // Keep pre-step references so a lethal hit still has its post-move position.
      for (const { agent, health } of before) {
        if (agent.health < health) record.hits.push({ tick: sim.tick, id: agent.id,
          site: address(cellAt(sim.world.terrain!, agent.x, agent.y)), fatal: agent.health <= 0 });
      }
    }
    for (const { sim, record } of branches) {
      if (sim.random.state !== control.sim.random.state) record.firstRandomDifference ??= sim.tick;
      const same = (other: Simulation) => isDeepStrictEqual(sim.agents, other.agents)
        && isDeepStrictEqual(sim.world.food, other.world.food);
      record.matchesControl &&= same(control.sim);
      record.matchesPermanent &&= same(permanent.sim);
    }
  }
  return { control: control.record, permanent: permanent.record, pulses: pulses.map(p => p.record) };
}

export function sanctuary() {
  const config = startMeadow().start.initialConfig;
  const seed = 6, site = 'N9';
  config.seed = seed;
  Object.assign(config.agents, { population: 8, hunterRatio: .125, metabolism: 1.5, reproductionThreshold: 140 });
  const sim = new Simulation(config);
  const hunterId = hunter(sim).id;
  const founders = sim.agents.filter(a => a.species !== 'hunter').map(a => a.id);
  const baseline = victims(sim, founders);
  const tested = sim.world.terrain!.cells.length;
  const changed = [];
  for (let cell = 0; cell < tested; cell++) {
    const trial = new Simulation(config);
    trial.applyHabitat({ tool: 'sanctuary', cells: [cell] });
    const ids = victims(trial, founders);
    if (!isDeepStrictEqual(baseline, ids)) changed.push({ site: address(cell), victims: ids });
  }
  return { seed, site, hunterId, decisionInterval: config.simulation.decisionInterval,
    ...trace(config, parseAddress(site)), sites: { tested, changed }, panel: seedPanel(config, founders) };
}
