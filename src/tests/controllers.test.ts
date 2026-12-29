import { describe, expect, it } from 'vitest';
import { BUILTIN_CONTROLLERS, CooperativeController, ForagerController, HunterController, RandomController } from '../agents/controllers';
import { evolvedForager } from '../agents/EvolvedForager';
import { Simulation } from '../engine/Simulation';
import { cloneConfig, DEFAULT_CONFIG } from '../experiments/config';
import type { AgentController, AgentObservation, AgentView, ControllerContext, Species } from '../engine/types';
import { DEFAULT_GENOME } from '../evolution/Genome';

const context = (parameters: Record<string, number> = {}): ControllerContext => ({ random: () => 0.5, parameters });

function observation(species: Species = 'forager', changes: Partial<AgentObservation> = {}): AgentObservation {
  const config = cloneConfig(DEFAULT_CONFIG);
  config.agents.population = 1;
  config.agents.hunterRatio = config.agents.cooperativeRatio = config.agents.randomRatio = 0;
  config.world.obstacles = 0;
  config.resources.count = 0;
  const simulation = new Simulation(config);
  const agent = simulation.agents[0];
  Object.assign(agent, { species, x: 100, y: 100, energy: 80, angle: 0 });
  agent.memory.heading = 0;
  return { ...simulation.observe(agent), ...changes };
}

function neighbor(id: number, species: Species, x = 110, y = 100, energy = 30): AgentView {
  return { id, species, x, y, energy, health: 60, foodMemory: null };
}

describe('controller contracts', () => {
  it('keeps wall avoidance specific to each policy and leaves stationary steering intact', () => {
    const at = (x: number, distance?: number): AgentObservation => {
      const base = observation();
      return {
        ...base, self: { ...base.self, x },
        food: distance === undefined ? [] : [{ id: 0, x: x + distance, y: base.self.y, amount: 5, capacity: 10 }],
      };
    };
    const wallEffect = (controller: AgentController, distance?: number) =>
      controller.decide(at(10, distance), context()).steering.x - controller.decide(at(100, distance), context()).steering.x;
    expect(wallEffect(ForagerController)).toBeCloseTo(1.5);
    expect(wallEffect(ForagerController, 30)).toBe(0);
    expect(wallEffect(evolvedForager, 30)).toBeCloseTo(1.5);
    expect(wallEffect(evolvedForager, 6)).toBe(0);
  });

  it.each(BUILTIN_CONTROLLERS.map(controller => [controller.id, controller] as const))('%s returns finite bounded actions for empty, overlapping, and crowded observations', (_id, controller) => {
    const species: Species = controller.id === 'hunter' ? 'hunter' : controller.id === 'cooperative' ? 'cooperator' : controller.id === 'random' ? 'random' : 'forager';
    const cases = [
      observation(species),
      observation(species, { food: [{ id: 0, x: 100, y: 100, amount: 5, capacity: 20 }] }),
      observation(species, { threats: [neighbor(2, 'hunter', 100, 100)], prey: [neighbor(3, 'forager', 100, 100)] }),
      observation(species, { obstacles: [{ id: 1, x: 100, y: 100, radius: 35 }, { id: 2, x: 101, y: 99, radius: 20 }], food: [{ id: 0, x: 120, y: 120, amount: 10, capacity: 20 }] }),
    ];
    for (const item of cases) {
      if (controller.id === 'heritable-forager') item.self.traits.genome = [...DEFAULT_GENOME];
      const before = JSON.stringify(item);
      const action = controller.decide(item, context());
      expect(Number.isFinite(action.steering.x)).toBe(true);
      expect(Number.isFinite(action.steering.y)).toBe(true);
      expect(action.throttle).toBeGreaterThanOrEqual(0);
      expect(action.throttle).toBeLessThanOrEqual(1);
      expect(['searching', 'foraging', 'fleeing', 'hunting', 'resting', 'sharing']).toContain(action.behavior);
      expect(JSON.stringify(item)).toBe(before);
    }
  });
});

describe('foraging and local memory', () => {
  it('flees a visible hunter before pursuing food', () => {
    const input = observation('forager', { threats: [neighbor(2, 'hunter', 120)], food: [{ id: 0, x: 120, y: 100, amount: 10, capacity: 20 }] });
    const action = ForagerController.decide(input, context());
    expect(action.behavior).toBe('fleeing');
    expect(action.steering.x).toBeLessThan(0);
    expect(action.targetId).toBe(2);
    expect(action.eat).toBeUndefined();
  });

  it('approaches and remembers food, then stops to eat in reach', () => {
    const input = observation('forager', { tick: 50, food: [{ id: 7, x: 130, y: 100, amount: 10, capacity: 20 }] });
    const approach = ForagerController.decide(input, context());
    expect(approach.steering.x).toBeGreaterThan(0);
    expect(approach.throttle).toBeGreaterThan(0);
    expect(approach.remember).toEqual({ id: 7, x: 130, y: 100, seenTick: 50 });
    const nearby = ForagerController.decide({ ...input, food: [{ id: 7, x: 105, y: 100, amount: 10, capacity: 20 }] }, context());
    expect(nearby.eat).toBe(7);
    expect(nearby.throttle).toBe(0);
  });

  it('follows fresh memory and drops stale memory', () => {
    const input = observation('forager', { tick: 100 });
    input.self.memory.food = { id: 8, x: 160, y: 100, seenTick: 50 };
    const remembered = ForagerController.decide(input, context());
    expect(remembered.targetId).toBe(8);
    expect(remembered.steering.x).toBeGreaterThan(0);
    const stale = ForagerController.decide({ ...input, tick: 400 }, context());
    expect(stale.remember).toBeNull();
    expect(stale.targetId).toBeUndefined();
  });

  it('rests at high energy while signaling reproduction', () => {
    const input = observation();
    const full = { ...input, self: { ...input.self, energy: input.self.traits.maxEnergy } };
    const action = ForagerController.decide(full, context());
    expect(action).toMatchObject({ throttle: 0, behavior: 'resting', reproduce: true });
  });
});

describe('cooperative behavior', () => {
  it('shares only when the configured energy threshold is met', () => {
    const input = observation('cooperator', { allies: [neighbor(2, 'forager')] });
    const rich = { ...input, self: { ...input.self, energy: 110 } };
    expect(CooperativeController.decide(rich, context()).share).toBe(2);
    expect(CooperativeController.decide(rich, context({ shareThreshold: 120 })).share).toBeUndefined();
  });

  it('does not share with distant or sufficiently fed allies', () => {
    const input = observation('cooperator', { allies: [neighbor(2, 'forager', 130), neighbor(3, 'forager', 110, 100, 60)] });
    const action = CooperativeController.decide({ ...input, self: { ...input.self, energy: 110 } }, context());
    expect(action.share).toBeUndefined();
  });

  it('uses a nearby ally’s fresh food memory without mutating it', () => {
    const ally = neighbor(2, 'cooperator');
    ally.foodMemory = { id: 9, x: 170, y: 100, seenTick: 20 };
    const input = observation('cooperator', { tick: 50, allies: [ally] });
    const action = CooperativeController.decide(input, context());
    expect(action.targetId).toBe(9);
    expect(action.remember).toEqual(ally.foodMemory);
    expect(action.remember).not.toBe(ally.foodMemory);
    expect(ForagerController.decide(input, context()).targetId).toBeUndefined();
  });
});

describe('hunting and random baseline', () => {
  it('pursues observed prey and attacks its identity', () => {
    const input = observation('hunter', { prey: [neighbor(5, 'forager', 140)] });
    const action = HunterController.decide(input, context());
    expect(action).toMatchObject({ behavior: 'hunting', throttle: 1, attack: 5, targetId: 5 });
    expect(action.steering.x).toBeGreaterThan(0);
  });

  it('hunters wander when prey is absent and rest at high energy', () => {
    const input = observation('hunter');
    expect(HunterController.decide(input, context()).behavior).toBe('searching');
    expect(HunterController.decide({ ...input, self: { ...input.self, energy: input.self.traits.maxEnergy } }, context()).behavior).toBe('resting');
  });

  it('the random baseline only eats food already in reach', () => {
    const input = observation('random', { food: [{ id: 1, x: 115, y: 100, amount: 5, capacity: 20 }, { id: 2, x: 105, y: 100, amount: 5, capacity: 20 }] });
    const action = RandomController.decide(input, context());
    expect(action.eat).toBe(2);
    expect(action.behavior).toBe('searching');
    expect(action.remember).toBeUndefined();
  });
});
