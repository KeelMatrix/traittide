import { Simulation } from '../../src/engine/Simulation';
import { presetConfig } from '../../src/experiments/config';

const seeds = Array.from({ length: 32 }, (_, i) => i + 1);
const seconds = 36;

/** IDs 1–4 always spawn first. Change their policy without changing who spawns where. */
function arm(label: string, regeneration: number, {
  dt = .1, decisionInterval = 5, shareThreshold = 140, policy = 'mixed',
}: { dt?: number; decisionInterval?: number; shareThreshold?: number; policy?: 'mixed' | 'plain' | 'reversed' } = {}) {
  const byId = Array<number>(8).fill(0);
  let shares = 0, totalFood = 0, hiddenMeals = 0, borrowedTargets = 0;
  const survivors = seeds.map(seed => {
    const config = presetConfig('cooperation', seed);
    config.world = { width: 100, height: 100, obstacles: 0 };
    Object.assign(config.simulation, { fixedDeltaTime: dt, decisionInterval });
    // Everyone can see across the arena. Neither policy can reach 160 energy and reproduce.
    Object.assign(config.agents, { population: 8, perception: 150, metabolism: 4, reproductionThreshold: 160 });
    config.resources = { count: 1, capacity: 80, regeneration };
    const c = config.controllers;
    c.cooperator.parameters.shareThreshold = shareThreshold;
    if (policy === 'plain') c.cooperator = c.forager;
    if (policy === 'reversed') [c.forager, c.cooperator] = [c.cooperator, c.forager];
    const sim = new Simulation(config);
    for (let tick = 0; tick < seconds / dt; tick++) {
      // One patch, classic world, constant climate. Growth precedes sensing.
      const hidden = sim.world.food[0].amount + regeneration * dt < 1;
      const meals = sim.counters.feedingEvents;
      const uninformed = sim.agents.filter(a => !a.memory.food);
      sim.step();
      if (hidden) hiddenMeals += sim.counters.feedingEvents - meals;
      // Only a borrowed memory can turn empty memory into a remembered
      // target while searching. Direct sightings switch to foraging.
      for (const a of uninformed) if (a.behavior === 'searching' && a.memory.food) borrowedTargets++;
    }
    shares += sim.counters.sharingEvents;
    totalFood += sim.counters.foodConsumed;
    for (const a of sim.agents) byId[a.id - 1]++;
    return sim.agents.map(a => a.id);
  });
  // Rows follow seed order. Event counts and food units sum over all runs in this arm.
  return { label, regeneration, dt, decisionInterval, shareThreshold, policy, survivors, byId,
    shares, totalFood: Number(totalFood.toFixed(3)), hiddenMeals, borrowedTargets };
}

export function ration() {
  return { seeds, seconds, arms: [
    ...[8, 9, 9.99, 9.999, 10].map(rate => arm(`rate-${rate}`, rate)),
    ...[9.999, 10].flatMap(rate => [
      arm(`plain-${rate}`, rate, { policy: 'plain' }),
      arm(`reversed-${rate}`, rate, { policy: 'reversed' }),
      arm(`donations-${rate}`, rate, { shareThreshold: 100 }),
      arm(`every-tick-${rate}`, rate, { decisionInterval: 1 }),
      arm(`half-step-${rate}`, rate, { dt: .05, decisionInterval: 10 }),
    ]),
  ] };
}
