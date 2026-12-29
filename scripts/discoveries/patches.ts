import { isDeepStrictEqual } from 'node:util';
import { BUILTIN_CONTROLLERS } from '../../src/agents/controllers';
import type { WorldCheckpoint } from '../../src/engine/Checkpoint';
import { hypot } from '../../src/engine/math';
import { Random } from '../../src/engine/Random';
import { Simulation } from '../../src/engine/Simulation';
import type { AgentController, AgentObservation } from '../../src/engine/types';
import { startMeadow, youngsters } from '../../src/experiments/CloverHollow';
import { address } from '../../src/experiments/pipAddress';
import { pipSites } from '../../src/experiments/PipCase';

const [west, east] = youngsters.map(child => child.site);
const pip = 8;
const recovery = 240;

function finish(sim: Simulation, start: WorldCheckpoint) {
  sim.step(recovery - sim.tick);
  const alive = new Set(sim.agents.map(a => a.id));
  return start.agents.map(a => a.id).filter(id => alive.has(id));
}

function pulseAt(start: WorldCheckpoint, tick: number) {
  const sim = Simulation.restore(start);
  sim.step(tick - sim.tick);
  sim.applyHabitat({ tool: 'plant', cells: [east] });
  sim.step();
  sim.applyHabitat({ tool: 'remove-plant', cells: [east] });
  return finish(sim, start);
}

// Record the two decisions around the first random-stream divergence and the
// race for food #3 at F5. Tick labels on meals denote completed steps.
function witness(start: WorldCheckpoint, arm: 'control' | 'fixed' | 'pulse') {
  const patch = start.nextFoodId;
  // Pass observations and context straight through. Read the detached inputs
  // at the actual decision (after regrowth), without drawing another number.
  const observed = new Map<number, { input: AgentObservation; state: number }>();
  let pipSawL7 = false;
  const observers = BUILTIN_CONTROLLERS.map((controller): AgentController => ({
    ...controller,
    decide(o, context) {
      if (o.self.id === pip && o.food.some(f => f.id === patch)) pipSawL7 = true;
      if ((o.tick === 129 && o.self.id === 6) || (o.tick === 132 && o.self.id === pip)) {
        observed.set(o.tick, { input: o, state: sim.random.state });
      }
      return controller.decide(o, context);
    },
  }));
  const sim: Simulation = Simulation.restore(start, observers);
  let checkpoint = start;
  let firstMealTick: number | null = null;
  let previous = new Map(start.chronicle!.living.map(l => [l.origin.agentId, l.feedings]));
  let fed: number[] = [];
  const randomStates: number[] = [];
  const positions: (number[] | null)[] = [];
  const seesPatch = (id: number) => sim.observe(sim.agents.find(a => a.id === id)!).food.some(f => f.id === patch);
  function advance(to: number) {
    while (sim.tick < to) {
      sim.step();
      checkpoint = sim.checkpoint();
      randomStates.push(checkpoint.randomState);
      const a = sim.agents.find(a => a.id === pip);
      positions.push(a ? [a.x, a.y] : null);
      // Visual pulses suppress repeat feeding events. Use the chronicle instead.
      const current = new Map(checkpoint.chronicle!.living.map(l => [l.origin.agentId, l.feedings]));
      fed = [...current].filter(([id, count]) => count > (previous.get(id) ?? 0)).map(([id]) => id);
      if (fed.includes(pip)) firstMealTick ??= sim.tick;
      previous = current;
    }
  }
  function meal(tick: number) {
    advance(tick);
    const a = sim.agents.find(a => a.id === pip)!;
    const food = sim.world.food.find(f => f.id === 3)!;
    const feeders = checkpoint.actions.filter(([id, action]) => action.eat === food.id && fed.includes(id)).map(([id]) => id);
    return { distance: +hypot(a.x - food.x, a.y - food.y).toFixed(2), feeders, remaining: +food.amount.toFixed(3) };
  }

  if (arm === 'fixed') sim.applyHabitat({ tool: 'plant', cells: [east] });
  advance(123);
  if (arm === 'pulse') sim.applyHabitat({ tool: 'plant', cells: [east] });
  const seeingL7At123 = sim.agents.map(a => a.id).filter(seesPatch);
  advance(124);
  const amountAt124 = sim.world.food.find(f => f.id === patch)?.amount ?? null;
  if (arm === 'pulse') sim.applyHabitat({ tool: 'remove-plant', cells: [east] });
  advance(129);
  const bramble = new Map(checkpoint.actions).get(7)!; // decided at 128
  advance(130);
  const cloverAction = new Map(checkpoint.actions).get(6);
  advance(133);
  const pipAction = new Map(checkpoint.actions).get(pip);
  if (observed.size !== 2) throw new Error('Expected Clover and Pip to decide at ticks 129 and 132.');
  const at160 = meal(160), at161 = meal(161);
  advance(recovery);
  const death = checkpoint.chronicle!.recent.find(f => f.kind === 'death' && f.agentId === pip);
  return {
    randomStates, positions, observed, cloverAction, pipAction,
    record: {
      survivors: finish(sim, start), pipDeathTick: death?.tick ?? null, cause: death?.kind === 'death' ? death.cause : null,
      firstMealTick, pipSawL7, seeingL7At123, amountAt124,
      brambleAt128: { target: bramble.targetId ?? null, behavior: bramble.behavior, wandered: bramble.heading !== undefined },
      at160, at161,
    },
  };
}

export function patches() {
  const { start } = startMeadow();
  const baseline = witness(start, 'control');
  const control = baseline.record;
  function compare(arm: 'fixed' | 'pulse') {
    const trace = witness(start, arm);
    const index = 129 - start.tick - 1;
    const oneMoreDraw = new Random(trace.randomStates[index]);
    oneMoreDraw.next();
    // Cross replay: keep Pip's treated observation and substitute only the
    // untouched run's random input. This isolated decision never enters a world.
    const { input } = trace.observed.get(132)!;
    const controller = BUILTIN_CONTROLLERS.find(c => c.id === input.self.controller)!;
    const replay = controller.decide(input, {
      random: new Random(baseline.observed.get(132)!.state).next,
      parameters: start.config.controllers[input.self.species].parameters,
    });
    function firstDifference(a: unknown[], b: unknown[]) {
      const i = a.findIndex((value, j) => !isDeepStrictEqual(value, b[j]));
      return i < 0 ? null : start.tick + i + 1;
    }
    return {
      ...trace.record,
      firstDifferentRandomState: firstDifference(baseline.randomStates, trace.randomStates),
      firstDifferentPipPosition: firstDifference(baseline.positions, trace.positions),
      oneDrawBehindAt129: oneMoreDraw.state === baseline.randomStates[index],
      sameCloverObservationAt129: isDeepStrictEqual(baseline.observed.get(129)!.input, trace.observed.get(129)!.input),
      sameCloverActionAt129: isDeepStrictEqual(baseline.cloverAction, trace.cloverAction),
      samePipObservationAt132: isDeepStrictEqual(baseline.observed.get(132)!.input, input),
      samePipActionAt132: isDeepStrictEqual(baseline.pipAction, trace.pipAction),
      controlRandomRestoresPipAction: isDeepStrictEqual(baseline.pipAction, replay),
    };
  }
  const pulseCount = recovery - start.tick;
  const changedPulses = Array.from({ length: pulseCount }, (_, i) => {
    const tick = start.tick + i;
    return { tick, survivors: pulseAt(start, tick) };
  }).filter(s => !isDeepStrictEqual(s.survivors, control.survivors));

  function plant(cells: number[]) {
    const sim = Simulation.restore(start);
    sim.applyHabitat({ tool: 'plant', cells: cells.sort((a, b) => a - b) });
    return finish(sim, start);
  }
  // The puzzle excludes its original D7. Include it for the full paired sweep.
  const cells = [...pipSites().map(s => s.cell), west].sort((a, b) => a - b);
  const sites = cells.map(cell => ({ site: address(cell), single: plant([cell]), pair: plant([cell, east]) }));
  const pipLost = sites.filter(s => s.single.includes(pip) && !s.pair.includes(pip));
  const summary = {
    better: sites.filter(s => s.pair.length > s.single.length).length,
    same: sites.filter(s => s.pair.length === s.single.length).length,
    worse: sites.filter(s => s.pair.length < s.single.length).length,
    pipLost: pipLost.length,
    pipLostDespiteGain: pipLost.filter(s => s.pair.length > s.single.length).length,
    pipGained: sites.filter(s => !s.single.includes(pip) && s.pair.includes(pip)).length,
    allSingle: sites.filter(s => s.single.length === start.agents.length).length,
    allPair: sites.filter(s => s.pair.length === start.agents.length).length,
  };
  return { seed: start.config.seed, control, fixed: compare('fixed'), pulse: compare('pulse'), pulseCount, changedPulses, summary, sites };
}
