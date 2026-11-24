import { livingWorldConfig } from '../experiments/livingWorld';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { World } from '../engine/World';
import { presetConfig } from '../experiments/config';
import { runExperiment } from '../experiments/ExperimentRunner';
import { SPECIES, type AgentController, type ExperimentConfig, type ExternalCommand, type Memory } from '../engine/types';
import type { WorkerCommand, WorkerResponse } from '../workers/protocol';

function smallConfig(population = 2): ExperimentConfig {
  const config = presetConfig('balanced', 7);
  config.world = { width: 100, height: 100, obstacles: 0 };
  Object.assign(config.agents, { population, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0, speed: 150, metabolism: 0 });
  Object.assign(config.simulation, { fixedDeltaTime: 0.1, decisionInterval: 30, sampleInterval: 3 });
  config.resources.count = 0;
  return config;
}

function customSimulation(decide: AgentController['decide'], population = 2): Simulation {
  const config = smallConfig(population);
  for (const species of SPECIES) config.controllers[species] = { id: 'test', parameters: {} };
  return new Simulation(config, [{ id: 'test', version: '1', decide }]);
}

describe('swept movement regressions', () => {
  it.each([
    { name: 'maximum-speed forager', start: 35, speed: 150 },
    { name: 'fast hunter crossing the whole circle', start: 41, speed: 183 },
  ])('prevents tunneling and projection acceleration for $name', ({ start, speed }) => {
    const simulation = customSimulation(() => ({ steering: { x: 1, y: 0 }, throttle: 1, behavior: 'searching' }), 1);
    const agent = simulation.agents[0];
    Object.assign(agent, { x: start, y: 50 });
    agent.traits.speed = speed;
    if (speed > 150) agent.species = 'hunter';
    simulation.world.obstacles = [{ id: 0, x: 50, y: 50, radius: 4 }];
    simulation.world.obstacleIndex.rebuild(simulation.world.obstacles);
    simulation.step();
    expect(agent.x).toBeLessThanOrEqual(42);
    expect(agent.x).toBeGreaterThan(41.99);
    expect(Math.hypot(agent.x - start, agent.y - 50)).toBeLessThanOrEqual(speed * 0.1);
    expect(Math.hypot(agent.x - 50, agent.y - 50)).toBeGreaterThanOrEqual(8);
    simulation.step(10);
    expect(agent.x).toBeLessThanOrEqual(42);
  });

  it('keeps the entire swept path clear at different approach angles', () => {
    const world = new World(100, 100);
    world.obstacles = [{ id: 0, x: 50, y: 50, radius: 4 }];
    world.obstacleIndex.rebuild(world.obstacles);
    for (let degrees = 0; degrees < 360; degrees += 5) {
      const angle = degrees * Math.PI / 180;
      const from = { x: 50 + 9 * Math.cos(angle), y: 50 + 9 * Math.sin(angle) };
      const delta = { x: -18 * Math.cos(angle), y: -18 * Math.sin(angle) };
      const end = world.move(from, delta);
      expect(Math.hypot(end.x - from.x, end.y - from.y)).toBeLessThanOrEqual(18);
      for (let sample = 0; sample <= 10; sample++) {
        const t = sample / 10;
        expect(Math.hypot(from.x + (end.x - from.x) * t - 50, from.y + (end.y - from.y) * t - 50)).toBeGreaterThanOrEqual(8 - 1e-8);
      }
    }
  });

  it('chooses the nearest obstruction and preserves boundary margins', () => {
    const world = new World(200, 100);
    world.obstacles = [{ id: 2, x: 90, y: 50, radius: 8 }, { id: 1, x: 50, y: 50, radius: 4 }];
    world.obstacleIndex.rebuild(world.obstacles);
    expect(world.move({ x: 20, y: 50 }, { x: 140, y: 0 }).x).toBeCloseTo(42, 5);
    expect(world.move({ x: 190, y: 10 }, { x: 20, y: -20 })).toEqual({ x: 196, y: 4 });
    expect(world.move({ x: 20, y: 20 }, { x: 0, y: 0 })).toEqual({ x: 20, y: 20 });
  });
});

describe('accepted controller memory regressions', () => {
  it('detaches reused scratch memory between agents and cached decisions', () => {
    const scratch = { id: 0, x: 10, y: 50, seenTick: 0 };
    const simulation = customSimulation(observation => {
      scratch.x = observation.self.id * 10;
      return { steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting', remember: scratch };
    });
    simulation.step();
    expect(simulation.agents.map(agent => agent.memory.food?.x)).toEqual([10, 20]);
    const hash = simulation.stateHash();
    scratch.x = 9999;
    scratch.id = -1;
    expect(simulation.stateHash()).toBe(hash);
    simulation.step();
    expect(simulation.agents.map(agent => agent.memory.food?.x)).toEqual([10, 20]);
    expect(simulation.agents.map(agent => agent.memory.food?.id)).toEqual([0, 0]);
  });

  it.each([
    { id: -1, x: 10, y: 10, seenTick: 0 },
    { id: 0.5, x: 10, y: 10, seenTick: 0 },
    { id: 0, x: 10, y: 10, seenTick: -1 },
    { id: 0, x: 10, y: 10, seenTick: 0.5 },
    { id: 0, x: Number.POSITIVE_INFINITY, y: 10, seenTick: 0 },
    { id: 0, x: 10, y: Number.NaN, seenTick: 0 },
    { id: 0, x: 101, y: 10, seenTick: 0 },
    { id: 0, x: 10, y: -1, seenTick: 0 },
  ])('rejects invalid memory %j', remember => {
    const simulation = customSimulation(() => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting', remember }));
    expect(() => simulation.step()).toThrow('invalid memory');
  });

  it('accepts remembered food outside current perception and permits clearing it', () => {
    let remember: Memory['food'] = { id: 50, x: 95, y: 95, seenTick: 0 };
    const simulation = customSimulation(() => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting', remember }), 1);
    simulation.config.simulation.decisionInterval = 1;
    Object.assign(simulation.agents[0], { x: 5, y: 5 });
    simulation.agents[0].traits.perception = 10;
    simulation.step();
    expect(simulation.agents[0].memory.food).toEqual(remember);
    expect(simulation.agents[0].memory.food).not.toBe(remember);
    remember = null;
    simulation.step();
    expect(simulation.agents[0].memory.food).toBeNull();
  });
});

describe('actual simulation worker protocol', () => {
  let messages: WorkerResponse[];
  const send = (data: WorkerCommand) => {
    const scope = globalThis as unknown as { onmessage: (event: MessageEvent<WorkerCommand>) => void };
    scope.onmessage({ data } as MessageEvent<WorkerCommand>);
  };
  const state = () => {
    const result = messages.filter((message): message is Extract<WorkerResponse, { type: 'state' }> => message.type === 'state').at(-1);
    if (!result) throw new Error('Worker did not publish state.');
    return result;
  };
  const complete = () => {
    const result = messages.find((message): message is Extract<WorkerResponse, { type: 'complete' }> => message.type === 'complete');
    if (!result) throw new Error('Worker did not complete batch.');
    return result.result;
  };

  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    messages = [];
    vi.stubGlobal('onmessage', null);
    vi.stubGlobal('postMessage', (message: WorkerResponse) => messages.push(structuredClone(message)));
    await import('../workers/SimulationWorker');
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('completes a zero-tick batch and applies every tick-zero command', () => {
    const config = smallConfig();
    const commands: ExternalCommand[] = [{ tick: 0, type: 'environment', values: { metabolism: 1.5 } }, { tick: 0, type: 'environment', values: { regeneration: 0 } }];
    send({ type: 'batch', config, ticks: 0, commands });
    expect(complete().stateHash).toBe(runExperiment(config, 0, commands).stateHash);
    expect(complete().commands).toEqual(commands);
    expect(state().snapshot.tick).toBe(0);
    expect(state().status).toMatchObject({ paused: true, batchRemaining: 0 });
    vi.advanceTimersByTime(50);
    expect(messages.filter(message => message.type === 'complete')).toHaveLength(1);
    expect(messages.filter(message => message.type === 'error')).toHaveLength(0);
  });

  it('sends generated terrain once per world epoch and sleeps while paused', () => {
    const config = smallConfig();
    config.version = 2;
    config.world = { width: 480, height: 360, obstacles: 2, habitat: { version: 1, biome: 'meadow' } };
    config.resources.count = 12;
    send({ type: 'reset', config, job: 8 });
    const first = state();
    expect(first.terrain?.cells.length).toBeGreaterThan(0);
    expect(first.snapshot.terrainId).toBe(first.terrain!.id);
    expect(first.snapshot).not.toHaveProperty('terrain');
    send({ type: 'step', job: 8 });
    expect(state().snapshot.terrainId).toBe(first.terrain!.id);
    expect(state()).not.toHaveProperty('terrain');
    expect(vi.getTimerCount()).toBe(0);
    const count = messages.length;
    vi.advanceTimersByTime(2000);
    expect(messages).toHaveLength(count);
    send({ type: 'reset', config: { ...config, seed: 0 }, job: 9 });
    expect(state().terrain!.id).not.toBe(first.terrain!.id);
    expect(state().epoch).toBe(first.epoch + 1);
  });

  it('acknowledges paused editor transactions and sends terrain only when its revision changes', () => {
    const config = smallConfig();
    config.version = 2;
    config.world = { width: 480, height: 360, obstacles: 0, habitat: { version: 1, biome: 'meadow' } };
    config.resources.count = 4;
    send({ type: 'init', config, job: 5 });
    send({ type: 'beginEdit', requestId: 1, job: 5 });
    expect(state().status).toMatchObject({ paused: true, editing: true });
    expect(messages.at(-1)).toMatchObject({ type: 'ack', requestId: 1 });
    send({ type: 'edit', edit: { tool: 'sanctuary', cells: [0] }, requestId: 2, job: 5 });
    expect(state().terrain).toMatchObject({ revision: 1, sanctuary: [0] });
    expect(state().snapshot.terrainRevision).toBe(1);
    send({ type: 'editEnvironment', values: { regeneration: 0.5 }, requestId: 3, job: 5 });
    expect(state()).not.toHaveProperty('terrain');
    send({ type: 'checkpoint', requestId: 4, job: 5 });
    expect(messages.at(-1)).toMatchObject({ type: 'checkpoint', requestId: 4, revision: 2, job: 5, checkpoint: { tick: 0 } });
    const count = messages.length;
    vi.advanceTimersByTime(2000);
    expect(messages).toHaveLength(count);
    expect(vi.getTimerCount()).toBe(0);
    send({ type: 'step', job: 5 });
    expect(state().status).toMatchObject({ editing: false, canUndo: false, canRedo: false });
    send({ type: 'undo', requestId: 5, job: 5 });
    expect(messages.at(-1)).toMatchObject({ type: 'error', requestId: 5 });
    expect(state().snapshot.tick).toBe(1);
  });

  it('suspends an inactive habitat and preserves its ecological trajectory across speeds and idle time', () => {
    const config = livingWorldConfig('drylands', 24);
    const initial = new Simulation(config);
    initial.step(117);
    send({ type: 'restore', checkpoint: initial.checkpoint() });
    send({ type: 'speed', speed: 5 });
    send({ type: 'pause', paused: false });
    vi.advanceTimersByTime(145);
    send({ type: 'inactive' });
    const paused = state().snapshot.tick;
    expect(paused).toBeGreaterThan(120);
    expect(state().status.paused).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(120_000);
    expect(state().snapshot.tick).toBe(paused);
    send({ type: 'speed', speed: 0.5 });
    send({ type: 'pause', paused: false });
    vi.advanceTimersByTime(125);
    send({ type: 'pause', paused: true });
    const tick = state().snapshot.tick;
    initial.step(tick - 117);
    send({ type: 'checkpoint', requestId: 10 });
    const saved = messages.at(-1);
    expect(saved?.type).toBe('checkpoint');
    if (saved?.type === 'checkpoint') expect(saved.checkpoint).toEqual(initial.checkpoint());
  });

  it('initializes, pauses, single-steps, and resets with a new epoch', () => {
    const config = smallConfig();
    send({ type: 'init', config });
    const initial = state();
    expect(initial.status.paused).toBe(false);
    expect(initial.snapshot.tick).toBe(0);
    send({ type: 'pause', paused: true });
    expect(vi.getTimerCount()).toBe(0);
    const idleMessages = messages.length;
    vi.advanceTimersByTime(1000);
    expect(messages).toHaveLength(idleMessages);
    expect(state().snapshot.tick).toBe(0);
    send({ type: 'step' });
    expect(state().snapshot.tick).toBe(1);
    expect(state().status.paused).toBe(true);
    send({ type: 'speed', speed: 2 });
    send({ type: 'reset', config });
    expect(state().epoch).toBe(initial.epoch + 1);
    expect(state().snapshot.tick).toBe(0);
    expect(state().snapshot.agents).toEqual(initial.snapshot.agents);
    expect(state().status).toMatchObject({ paused: true, speed: 2 });
  });

  it('parks a personal worker without changing its revision, decisions or edit history', () => {
    const config = livingWorldConfig('wetlands', 24);
    send({ type: 'reset', config });
    send({ type: 'step' });
    send({ type: 'beginEdit', requestId: 1 });
    send({ type: 'edit', edit: { tool: 'sanctuary', cells: [5] }, requestId: 2 });
    const previous = state();
    send({ type: 'park', capture: true, requestId: 3 });
    const saved = messages.at(-1);
    expect(saved?.type).toBe('checkpoint');
    send({ type: 'init', config });
    send({ type: 'step' });
    send({ type: 'undo', requestId: 4 });
    expect(messages.at(-1)).toMatchObject({ type: 'error', requestId: 4 });
    vi.advanceTimersByTime(60000);
    expect(vi.getTimerCount()).toBe(0);
    send({ type: 'unpark', requestId: 5 });
    expect(state()).toMatchObject({ revision: previous.revision, epoch: previous.epoch, status: { paused: true, editing: true, canUndo: true } });
    send({ type: 'checkpoint', requestId: 6 });
    expect(messages.at(-1)).toEqual({ ...saved, requestId: 6 });
  });

  it('matches headless execution including terminal-tick changes and export', () => {
    const config = smallConfig(12);
    const commands: ExternalCommand[] = [
      { tick: 0, type: 'environment', values: { metabolism: 1 } },
      { tick: 7, type: 'environment', values: { metabolism: 0.2 } },
      { tick: 24, type: 'environment', values: { regeneration: 2 } },
    ];
    send({ type: 'batch', config, ticks: 24, commands });
    vi.advanceTimersByTime(5);
    const expected = runExperiment(config, 24, commands);
    expect(complete().stateHash).toBe(expected.stateHash);
    expect(complete().summary).toEqual(expected.summary);
    expect(complete().commands).toEqual(commands);
    expect(state().snapshot.tick).toBe(24);
    expect(state().status).toMatchObject({ paused: true, batchRemaining: 0 });
    send({ type: 'export', requestId: 17 });
    const exported = messages.at(-1);
    expect(exported?.type).toBe('result');
    if (exported?.type === 'result') {
      expect(exported.requestId).toBe(17);
      expect(exported.result.stateHash).toBe(expected.stateHash);
    }
  });

  it('rejects a malformed batch without replacing the current simulation', () => {
    const config = smallConfig();
    send({ type: 'reset', config });
    send({ type: 'step' });
    const epoch = state().epoch;
    send({ type: 'batch', config, ticks: 5, commands: [{ tick: 6, type: 'environment', values: { metabolism: 1 } }] });
    expect(messages.at(-1)?.type).toBe('error');
    send({ type: 'pause', paused: true });
    expect(state().snapshot.tick).toBe(1);
    expect(state().epoch).toBe(epoch);
  });
});
