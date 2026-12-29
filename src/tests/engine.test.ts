import { describe, expect, it } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { applyExternalCommand } from '../experiments/ExperimentRunner';
import { SimulationClock } from '../engine/SimulationClock';
import { SpatialIndex } from '../engine/SpatialIndex';
import { Random } from '../engine/Random';
import { cloneConfig, DEFAULT_CONFIG } from '../experiments/config';
import { SPECIES, type Agent, type AgentController, type AgentView, type ExperimentConfig, type Food, type Obstacle } from '../engine/types';

function config(population = 1): ExperimentConfig {
  const value = cloneConfig(DEFAULT_CONFIG);
  value.world = { width: 300, height: 200, obstacles: 0 };
  Object.assign(value.simulation, { fixedDeltaTime: 0.1, decisionInterval: 1, sampleInterval: 1, historyLimit: 8, maxPopulation: 500 });
  Object.assign(value.agents, { population, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0, speed: 1, metabolism: 0, maxAge: 1000, reproductionThreshold: 100 });
  value.resources = { count: 0, capacity: 30, regeneration: 0 };
  return value;
}

const idle: AgentController['decide'] = () => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting' });

function controlled(decide: AgentController['decide'] = idle, population = 1): Simulation {
  const value = config(population);
  for (const species of SPECIES) value.controllers[species] = { id: 'test', parameters: {} };
  const simulation = new Simulation(value, [{ id: 'test', version: '1', decide }]);
  for (const agent of simulation.agents) Object.assign(agent, { x: 100, y: 100, energy: 80, health: 60, cooldown: 0, reproductionCooldown: 0 });
  return simulation;
}

const sumEnergy = (simulation: Simulation) => simulation.agents.reduce((sum, agent) => sum + agent.energy, 0);

describe('deterministic simulation', () => {
  it('reproduces an entire seeded trajectory including recorded live changes', () => {
    const value = config(60);
    Object.assign(value.agents, { hunterRatio: 0.15, cooperativeRatio: 0.25, randomRatio: 0.1, speed: 30, metabolism: 0.8 });
    value.resources.count = 80;
    value.resources.regeneration = 0.5;
    const first = new Simulation(value);
    first.step(120);
    first.applyEnvironment({ regeneration: 0.2, metabolism: 1.3 });
    first.step(180);
    first.applyEnvironment({ predatorEfficiency: 0.4 });
    first.step(300);
    const exported = first.result('2026-01-01T00:00:00.000Z');
    const replay = new Simulation(exported.config);
    for (const command of exported.commands) {
      replay.step(command.tick - replay.tick);
      applyExternalCommand(replay, command);
    }
    replay.step(exported.ticks - replay.tick);
    expect(replay.stateHash()).toBe(exported.stateHash);
    expect(replay.metrics()).toEqual(exported.summary);
    expect(replay.history).toEqual(exported.series);
    expect(exported.config.agents.metabolism).toBe(0.8);
    expect(exported.commands.map(command => command.tick)).toEqual([120, 300]);
  });

  it('changes the initialized state with the seed', () => {
    const firstConfig = config(10), secondConfig = config(10);
    secondConfig.seed++;
    expect(new Simulation(firstConfig).stateHash()).not.toBe(new Simulation(secondConfig).stateHash());
  });

  it('bounds history without losing the latest sample', () => {
    const simulation = controlled();
    simulation.step(30);
    expect(simulation.history).toHaveLength(8);
    expect(simulation.history.map(sample => sample.tick)).toEqual([23, 24, 25, 26, 27, 28, 29, 30]);
    const sample = simulation.history[0];
    simulation.step();
    expect(sample.tick).toBe(23);
    expect(sample.counters.behaviorSeconds.resting).toBeCloseTo(2.3);
  });
});

describe('energy, interactions, and lifecycle', () => {
  it('partitions reproduction energy with only the documented eight-unit cost', () => {
    const simulation = controlled(() => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting', reproduce: true }));
    const parent = simulation.agents[0];
    parent.energy = 120;
    parent.traits.genome = [0.4, -0.2];
    simulation.step();
    expect(simulation.agents).toHaveLength(2);
    expect(simulation.counters.births).toBe(1);
    expect(sumEnergy(simulation)).toBeCloseTo(112);
    const child = simulation.agents.find(agent => agent.id !== parent.id)!;
    expect(child.parentId).toBe(parent.id);
    expect(child.generation).toBe(parent.generation + 1);
    expect(child.energy).toBeCloseTo(112 * 0.45);
    expect(child.traits).toEqual(parent.traits);
    expect(child.traits).not.toBe(parent.traits);
    child.traits.genome![0] = 99;
    expect(parent.traits.genome[0]).toBe(0.4);
    simulation.step();
    expect(simulation.counters.births).toBe(1);
  });

  it('respects the population cap when multiple parents reproduce', () => {
    const simulation = controlled(() => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting', reproduce: true }), 2);
    simulation.config.simulation.maxPopulation = 3;
    for (const agent of simulation.agents) agent.energy = 120;
    simulation.step();
    expect(simulation.agents).toHaveLength(3);
    expect(simulation.counters.births).toBe(1);
    expect(sumEnergy(simulation)).toBeCloseTo(232);
  });

  it('accounts for feeding without creating energy or overfilling an agent', () => {
    const simulation = controlled(() => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'foraging', eat: 0 }));
    const agent = simulation.agents[0];
    agent.energy = agent.traits.maxEnergy - 1;
    simulation.world.food = [{ id: 0, x: agent.x, y: agent.y, amount: 20, capacity: 30 }];
    const before = agent.energy + simulation.world.food[0].amount;
    simulation.step();
    expect(agent.energy).toBe(agent.traits.maxEnergy);
    expect(simulation.world.food[0].amount).toBe(19);
    expect(agent.energy + simulation.world.food[0].amount).toBe(before);
    expect(simulation.counters.foodConsumed).toBe(1);
    expect(simulation.counters.feedingEvents).toBe(1);
    simulation.step();
    expect(simulation.counters.foodConsumed).toBe(1);
  });

  it('limits feeding to available food and regenerates only to capacity', () => {
    const simulation = controlled(() => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'foraging', eat: 0 }));
    simulation.world.food = [{ id: 0, x: 100, y: 100, amount: 0.3, capacity: 1 }];
    simulation.step();
    expect(simulation.world.food[0].amount).toBe(0);
    expect(simulation.agents[0].energy).toBeCloseTo(80.3);
    simulation.agents[0].x = 200;
    simulation.applyEnvironment({ regeneration: 10 });
    simulation.step(3);
    expect(simulation.world.food[0].amount).toBe(1);
  });

  it('counts one prey death and one reward when two hunters target it', () => {
    const simulation = controlled(observation => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: observation.self.species === 'hunter' ? 'hunting' : 'resting', attack: observation.self.species === 'hunter' ? 1 : undefined }), 3);
    const [prey, firstHunter, secondHunter] = simulation.agents;
    prey.health = 30;
    firstHunter.species = secondHunter.species = 'hunter';
    simulation.step();
    expect(simulation.agents.map(agent => agent.id)).toEqual([2, 3]);
    expect(simulation.counters.huntingEvents).toBe(1);
    expect(simulation.counters.predation).toBe(1);
    expect(simulation.counters.deaths).toBe(1);
    expect(firstHunter.energy).toBe(Math.min(firstHunter.traits.maxEnergy, 79 + 80 * simulation.config.agents.predatorEfficiency));
    expect(secondHunter.energy).toBe(80);
    simulation.step();
    expect(simulation.counters.deaths).toBe(1);
  });

  it('transfers cooperative energy, respects capacity, and honors cooldown', () => {
    const simulation = controlled(observation => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'sharing', share: observation.self.id === 1 ? 2 : undefined }), 2);
    const [donor, receiver] = simulation.agents;
    donor.species = 'cooperator';
    donor.energy = 110;
    receiver.energy = receiver.traits.maxEnergy - 7;
    const total = sumEnergy(simulation);
    simulation.step();
    expect(sumEnergy(simulation)).toBe(total);
    expect(receiver.energy).toBe(receiver.traits.maxEnergy);
    expect(donor.energy).toBe(103);
    expect(simulation.counters.energyShared).toBe(7);
    expect(simulation.counters.sharingEvents).toBe(1);
    receiver.energy -= 20;
    simulation.step();
    expect(simulation.counters.sharingEvents).toBe(1);
  });

  it('removes starvation and age deaths with distinct causes exactly once', () => {
    const simulation = controlled(idle, 2);
    simulation.config.agents.metabolism = 1;
    simulation.agents[0].energy = 0.05;
    simulation.agents[1].age = 9.95;
    simulation.agents[1].traits.maxAge = 10;
    simulation.step();
    expect(simulation.agents).toHaveLength(0);
    expect(simulation.counters).toMatchObject({ deaths: 2, starvation: 1, oldAge: 1, predation: 0 });
    expect(simulation.metrics().averageSurvival).toBeCloseTo((0.1 + 10.05) / 2);
    simulation.step(10);
    expect(simulation.counters.deaths).toBe(2);
  });
});

describe('empty and crowded worlds', () => {
  it('handles zero agents and zero resources without invalid metrics', () => {
    const simulation = new Simulation(config(0));
    simulation.step(60);
    expect(simulation.metrics()).toMatchObject({ population: 0, averageEnergy: 0, medianEnergy: 0, averageAge: 0, availableFood: 0, growthRate: 0, averageDistance: 0, averageSurvival: null });
    expect(JSON.stringify(simulation.result())).not.toMatch(/NaN|Infinity/);
  });

  it('can reach extinction in a food-free world', () => {
    const simulation = controlled(idle, 12);
    simulation.config.agents.metabolism = 10;
    simulation.step(100);
    expect(simulation.agents).toHaveLength(0);
    expect(simulation.counters.starvation).toBe(12);
    expect(simulation.metrics().population).toBe(0);
  });

  it('keeps agents finite and inside a dense minimum-size world', () => {
    const value = config(120);
    value.world = { width: 100, height: 100, obstacles: 200 };
    value.agents.speed = 150;
    const simulation = new Simulation(value);
    simulation.step(20);
    expect(simulation.agents).toHaveLength(120);
    for (const agent of simulation.agents) {
      expect([agent.x, agent.y, agent.vx, agent.vy, agent.energy].every(Number.isFinite)).toBe(true);
      expect(agent.x).toBeGreaterThanOrEqual(4);
      expect(agent.x).toBeLessThanOrEqual(96);
      expect(agent.y).toBeGreaterThanOrEqual(4);
      expect(agent.y).toBeLessThanOrEqual(96);
      for (const obstacle of simulation.world.obstacles) expect(Math.hypot(agent.x - obstacle.x, agent.y - obstacle.y)).toBeGreaterThanOrEqual(obstacle.radius + 4 - 1e-8);
    }
  });
});

describe('observations', () => {
  it('reflects births and age deaths at the completed tick boundary', () => {
    const simulation = controlled(() => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting', reproduce: true }), 2);
    const [parent, elderly] = simulation.agents;
    parent.energy = 120;
    elderly.age = elderly.traits.maxAge - 0.01;
    simulation.step();
    const child = simulation.agents[1];
    expect(child.parentId).toBe(parent.id);
    expect(simulation.observe(parent).allies.map(a => a.id)).toEqual([child.id]);
  });

  it('sees a neighbor that just crossed a spatial cell boundary', () => {
    const simulation = controlled(({ self }) => ({
      steering: { x: -1, y: 0 }, throttle: self.id === 1 ? 0 : 1, behavior: 'searching',
    }), 2);
    const [observer, approaching] = simulation.agents;
    observer.x = 65;
    observer.traits.perception = 10;
    approaching.x = 82;
    approaching.traits.speed = 100;
    simulation.world.agentIndex.rebuild(simulation.agents);
    expect(simulation.observe(observer).allies).toEqual([]);
    simulation.step();
    expect(simulation.observe(observer).allies.map(a => a.id)).toEqual([approaching.id]);
  });

  it('matches exhaustive nearest-neighbor sorting across crowded mixed populations and food', () => {
    const value = config(150);
    Object.assign(value.agents, { hunterRatio: 0.35, cooperativeRatio: 0.3, perception: 140 });
    value.resources.count = 200;
    const simulation = new Simulation(value);
    simulation.step(8);
    for (const self of simulation.agents.slice(0, 8).concat(simulation.agents.slice(-8))) {
      const nearest = (points: (Pick<Agent, 'id' | 'x' | 'y'>)[]) => points
        .map(p => ({ id: p.id, distance: Math.sqrt((self.x - p.x) ** 2 + (self.y - p.y) ** 2) }))
        .filter(p => p.distance <= self.traits.perception)
        .sort((a, b) => a.distance - b.distance || a.id - b.id)
        .slice(0, 24).map(p => p.id);
      const hunter = self.species === 'hunter';
      const view = simulation.observe(self);
      expect(view.allies.map(a => a.id)).toEqual(nearest(simulation.agents.filter(a => a !== self && (a.species === 'hunter') === hunter)));
      expect((hunter ? view.prey : view.threats).map(a => a.id)).toEqual(nearest(simulation.agents.filter(a => (a.species === 'hunter') !== hunter)));
      expect(view.food.map(f => f.id)).toEqual(nearest(simulation.world.food.filter(f => f.amount >= 1)));
    }
  });

  it('isolates nested agent, food, obstacle, ally memory, and world data', () => {
    const simulation = controlled(idle, 2);
    const [self, ally] = simulation.agents;
    self.traits.genome = [1, 2];
    self.memory.food = { id: 0, x: 100, y: 100, seenTick: 0 };
    ally.memory.food = { id: 0, x: 100, y: 100, seenTick: 0 };
    simulation.world.food = [{ id: 0, x: 100, y: 100, amount: 20, capacity: 30 }];
    simulation.world.obstacles = [{ id: 0, x: 110, y: 110, radius: 8 }];
    simulation.world.agentIndex.rebuild(simulation.agents);
    simulation.world.foodIndex.rebuild(simulation.world.food);
    simulation.world.obstacleIndex.rebuild(simulation.world.obstacles);
    const observation = simulation.observe(self);
    const detached = observation.self as Agent;
    detached.energy = -1;
    detached.traits.genome![0] = 99;
    detached.memory.food!.x = -1;
    detached.recentActions.push('Injected');
    (observation.allies[0] as AgentView).foodMemory!.x = -1;
    (observation.food[0] as Food).amount = 0;
    (observation.obstacles[0] as Obstacle).radius = 999;
    (observation.world as { width: number; height: number }).width = -1;
    expect(self.energy).toBe(80);
    expect(self.traits.genome).toEqual([1, 2]);
    expect(self.memory.food.x).toBe(100);
    expect(self.recentActions).toEqual(['Spawned']);
    expect(ally.memory.food.x).toBe(100);
    expect(simulation.world.food[0].amount).toBe(20);
    expect(simulation.world.obstacles[0].radius).toBe(8);
    expect(simulation.world.width).toBe(300);
  });

  it('only exposes nearby living entities and separates allies, threats, and prey', () => {
    const simulation = controlled(idle, 5);
    const [self, ally, hunter, distant, dead] = simulation.agents;
    self.traits.perception = 30;
    Object.assign(ally, { x: 112, y: 100 });
    Object.assign(hunter, { species: 'hunter', x: 125, y: 100 });
    Object.assign(distant, { x: 131, y: 100 });
    dead.health = 0;
    simulation.world.agentIndex.rebuild(simulation.agents);
    simulation.world.food = [{ id: 0, x: 130, y: 100, amount: 5, capacity: 10 }, { id: 1, x: 131, y: 100, amount: 5, capacity: 10 }, { id: 2, x: 100, y: 100, amount: 0.5, capacity: 10 }];
    simulation.world.foodIndex.rebuild(simulation.world.food);
    const observed = simulation.observe(self);
    expect(observed.allies.map(agent => agent.id)).toEqual([ally.id]);
    expect(observed.threats.map(agent => agent.id)).toEqual([hunter.id]);
    expect(observed.food.map(food => food.id)).toEqual([0]);
    expect(observed.prey).toHaveLength(0);
    self.species = 'hunter';
    const hunting = simulation.observe(self);
    expect(hunting.allies.map(agent => agent.id)).toEqual([hunter.id]);
    expect(hunting.prey.map(agent => agent.id)).toEqual([ally.id]);
    expect(hunting.threats).toHaveLength(0);
  });

  it('caps observations and orders equal-distance neighbors by identity', () => {
    const simulation = controlled(idle, 40);
    simulation.world.agentIndex.rebuild([...simulation.agents].reverse());
    expect(simulation.observe(simulation.agents[0]).allies.map(agent => agent.id)).toEqual(Array.from({ length: 24 }, (_, i) => i + 2));
  });
});

describe('spatial index', () => {
  it('matches brute force across negative cells, edges, and varied radii', () => {
    const random = new Random(15);
    const points = Array.from({ length: 800 }, (_, id) => ({ id, x: random.range(-200, 400), y: random.range(-200, 400) }));
    points.push({ id: 800, x: 0, y: 0 }, { id: 801, x: 30, y: 40 });
    const index = new SpatialIndex<typeof points[number]>(40);
    index.rebuild(points);
    for (const [x, y, radius] of [[0, 0, 0], [0, 0, 50], [-40, -40, 80], [39.999, 40, 2], [200, 300, 160], [-300, -300, 20]]) {
      const expected = points.filter(point => (point.x - x) ** 2 + (point.y - y) ** 2 <= radius ** 2).map(point => point.id).sort((a, b) => a - b);
      const actual = index.query(x, y, radius).map(point => point.id).sort((a, b) => a - b);
      expect(actual).toEqual(expected);
      expect(new Set(actual).size).toBe(actual.length);
    }
  });

  it('removes stale cells during rebuild', () => {
    const index = new SpatialIndex<{ x: number; y: number }>();
    index.rebuild([{ x: 0, y: 0 }]);
    index.rebuild([{ x: 100, y: 100 }]);
    expect(index.query(0, 0, 1)).toHaveLength(0);
    expect(index.query(100, 100, 0)).toHaveLength(1);
  });
});

describe('fixed-step scheduling', () => {
  it('preserves fractional time and applies speed to tick count', () => {
    const clock = new SimulationClock(0.1);
    let steps = 0;
    expect(clock.advance(0.04, () => steps++)).toBe(0);
    expect(clock.advance(0.06, () => steps++)).toBe(1);
    clock.setSpeed(2);
    expect(clock.advance(0.25, () => steps++)).toBe(5);
    expect(clock.dt).toBe(0.1);
    expect(steps).toBe(6);
  });

  it('pauses without catch-up and single-steps exactly once while paused', () => {
    const clock = new SimulationClock(0.1);
    let steps = 0;
    clock.advance(0.09, () => steps++);
    clock.setPaused(true);
    expect(clock.advance(100, () => steps++)).toBe(0);
    clock.singleStep(() => steps++);
    expect(steps).toBe(1);
    expect(clock.paused).toBe(true);
    clock.setPaused(false);
    expect(clock.advance(0.01, () => steps++)).toBe(0);
    expect(clock.advance(0.09, () => steps++)).toBe(1);
  });

  it('bounds accumulated wall time and rejects unsupported speeds', () => {
    const clock = new SimulationClock(0.1);
    expect(clock.advance(100, () => {})).toBe(10);
    expect(() => clock.setSpeed(3)).toThrow('Invalid simulation speed');
    expect(clock.advance(-1, () => {})).toBe(0);
  });
});
