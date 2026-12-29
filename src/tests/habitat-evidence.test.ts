import { expect, it } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { cloneConfig, DEFAULT_CONFIG } from '../experiments/config';
import { parseExperiment } from '../experiments/experimentFile';
import { applyExternalCommand } from '../experiments/ExperimentRunner';
import { naturalConfigurations, prepareNaturalCondition } from '../experiments/NaturalSelection';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';
import { SPECIES, type AgentController } from '../engine/types';

function config() {
  const c = cloneConfig(DEFAULT_CONFIG);
  c.version = 2;
  c.world = { width: 480, height: 264, obstacles: 4, habitat: { version: 1, biome: 'wetlands' } };
  c.agents.population = 12; c.resources.count = 24;
  c.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
  return c;
}

it('validates the recipe and recorded world identity before reproducing a habitat experiment', () => {
  const sim = new Simulation(config()); sim.step(5); sim.applyEnvironment({ regeneration: .8 }); sim.step(4);
  const result = sim.result(), imported = parseExperiment(JSON.stringify(result)).result!;
  expect(imported).toEqual(result);
  const replay = new Simulation(imported.config);
  replay.step(imported.commands[0].tick); applyExternalCommand(replay, imported.commands[0]); replay.step(imported.ticks - replay.tick);
  expect(replay.result(imported.createdAt)).toEqual(imported);
  expect(() => parseExperiment(JSON.stringify({ ...result, worldId: undefined }))).toThrow(/world identity/);
  expect(() => parseExperiment(JSON.stringify({ ...result, worldId: 'hab1-deadbeef' }))).toThrow(/world identity/);
  expect(() => parseExperiment(JSON.stringify({ ...result, engineVersion: '1.1.0' }))).toThrow(/engine version/);
  const changed = structuredClone(result);
  Object.assign(changed.config.world.habitat!, { version: 2 });
  expect(() => parseExperiment(JSON.stringify(changed))).toThrow(/generator version/);
});

it('matches actual terrain cells in a mutation comparison even when the recorded world identity is unchanged', () => {
  const [enabled, disabled] = naturalConfigurations(config(), true);
  const source = prepareNaturalCondition(enabled);
  expect(prepareNaturalCondition(disabled, source.initial).initial).toEqual(source.initial);
  const environment = JSON.parse(source.initial.environment);
  const id = environment.terrain.id;
  environment.terrain.cells[0] = environment.terrain.cells[0] === 'grass' ? 'rough' : 'grass';
  expect(environment.terrain.id).toBe(id);
  expect(() => prepareNaturalCondition(disabled, { ...source.initial, environment: JSON.stringify(environment) })).toThrow(/initial environment/);
});

it('reports observed transactions, retains a bounded recent window and expires old events', () => {
  const c = config();
  const controller: AgentController = { id: 'quiet-feeder', version: '1', decide: o => ({
    steering: { x: 0, y: 0 }, throttle: 0, behavior: 'foraging', eat: o.food[0]?.id, reproduce: true,
  }) };
  for (const species of SPECIES) c.controllers[species] = { id: controller.id, parameters: {} };
  Object.assign(c.agents, { population: 3, hunterRatio: 0, randomRatio: 0, cooperativeRatio: 0 });
  const sim = new Simulation(c, [controller]), [parent, dead, feeder] = sim.agents, source = sim.world.food[0];
  Object.assign(parent, { energy: 125, reproductionCooldown: 0 });
  Object.assign(feeder, { x: source.x, y: source.y, energy: 70 });
  dead.health = 0;
  sim.step();
  expect(sim.counters.births).toBe(1); expect(sim.counters.deaths).toBe(1); expect(sim.counters.foodConsumed).toBeGreaterThan(0);
  const child = sim.agents.find(a => a.parentId === parent.id)!;
  expect(sim.snapshot().events).toEqual(expect.arrayContaining([
    { kind: 'birth', tick: 1, agentId: child.id, x: child.x, y: child.y },
    { kind: 'death', tick: 1, agentId: dead.id, x: dead.x, y: dead.y },
    { kind: 'feeding', tick: 1, agentId: feeder.id, x: feeder.x, y: feeder.y },
  ]));
  sim.step(48);
  expect(sim.snapshot().events!.every(event => event.tick > 1)).toBe(true);

  c.agents.population = 120;
  const many = new Simulation(c, [controller]);
  for (const agent of many.agents) agent.health = 0;
  many.step();
  const events = many.snapshot().events!;
  expect(many.counters.deaths).toBe(120);
  expect(events).toHaveLength(96);
  expect(events[0].agentId).toBe(25);
  expect(events.at(-1)?.agentId).toBe(120);
});
