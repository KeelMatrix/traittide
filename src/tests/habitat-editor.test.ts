import { describe, expect, it } from 'vitest';
import { BIOMES, cellAt, type Biome } from '../engine/Terrain';
import { Simulation } from '../engine/Simulation';
import { PausedHabitatHistory } from '../engine/HabitatHistory';
import { livingWorldConfig } from '../experiments/livingWorld';
import { parseExperiment, toCSV } from '../experiments/experimentFile';
import { runExperiment } from '../experiments/ExperimentRunner';
import { buildLineageSummaries } from '../analytics/LineageResearch';
import type { AgentController } from '../engine/types';

function recipe(biome: Biome = 'meadow') {
  const c = livingWorldConfig(biome, 7);
  Object.assign(c.world, { width: 240, height: 240, obstacles: 0 });
  Object.assign(c.agents, { population: 0, hunterRatio: 0, cooperativeRatio: 0, randomRatio: 0 });
  Object.assign(c.simulation, { decisionInterval: 10, sampleInterval: 3, maxPopulation: 3 });
  c.resources.count = 1;
  return c;
}
function clearPlants(sim: Simulation) {
  sim.applyHabitat({ tool: 'remove-plant', cells: [...new Set(sim.world.food.map(f => cellAt(sim.world.terrain!, f.x, f.y)))] });
}

describe('habitat transactions', () => {
  it.each(BIOMES)('paints solid water, clipped corners and traversable crossings in %s', biome => {
    const sim = new Simulation(recipe(biome));
    clearPlants(sim);
    const cells = [11, 12, 21, 22, 23];
    if (cells.some(cell => sim.world.terrain!.cells[cell] !== 'grass')) sim.applyHabitat({ tool: 'ground', cells });
    sim.applyHabitat({ tool: 'water', cells: [22] });
    const t = sim.world.terrain!, start = { x: 36, y: 60 };
    expect(t.cells[22]).toBe('water');
    expect(sim.world.move(start, { x: 48, y: 0 }).x).toBeLessThan(44);
    const corner = sim.world.move({ x: 36, y: 36 }, { x: 36, y: 36 });
    expect(corner.x).toBeLessThan(44);
    expect(corner.y).toBeLessThan(44);
    sim.applyHabitat({ tool: 'crossing', cells: [22] });
    expect(sim.world.move(start, { x: 48, y: 0 })).toEqual({ x: 84, y: 60 });
    expect(sim.snapshot().terrainRevision).toBe(t.revision! + 1);
    expect(t.cells[22]).toBe('water');
  });
  it('removes the last plant, introduces creatures and regenerates a sparse, stable food ID', () => {
    const sim = new Simulation(recipe()), oldId = sim.world.food[0].id;
    clearPlants(sim);
    expect(sim.world.clear(sim.world.freePosition(sim.random))).toBe(true);
    sim.applyHabitat({ tool: 'introduce', species: 'cooperator', cells: [22] });
    sim.applyHabitat({ tool: 'plant', cells: [22] });
    const plant = sim.world.food[0];
    expect(plant.id).toBe(oldId + 1);
    expect(sim.world.foodWithId(plant.id)).toBe(plant);
    expect(sim.world.foodWithId(oldId)).toBeUndefined();
    sim.step();
    expect(sim.counters.foodConsumed).toBeGreaterThan(0);
    expect(plant.amount).toBeLessThan(plant.capacity);
    sim.agents[0].x = 160;
    const depleted = plant.amount;
    sim.applyEnvironment({ regeneration: 2 });
    sim.step();
    expect(plant.amount).toBeGreaterThan(depleted);
  });
  it('validates whole gestures before allocating, drawing random values or changing any entity', () => {
    const sim = new Simulation(recipe());
    clearPlants(sim);
    sim.applyHabitat({ tool: 'introduce', species: 'forager', cells: [22] });
    sim.applyHabitat({ tool: 'plant', cells: [24] });
    sim.step(2);
    const before = sim.checkpoint();
    expect(() => sim.applyHabitat({ tool: 'water', cells: [11, 22] })).toThrow(/cover/);
    expect(() => sim.applyHabitat({ tool: 'water', cells: [11, 24] })).toThrow(/cover/);
    expect(() => sim.applyHabitat({ tool: 'rock', cells: [11, 22] })).toThrow(/clear/);
    expect(() => sim.applyHabitat({ tool: 'introduce', species: 'forager', cells: [11, 12, 13] })).toThrow(/population limit/);
    expect(() => sim.applyHabitat({ tool: 'rock', cells: [11, 11] })).toThrow(/unique/);
    expect(() => sim.applyHabitat({ tool: 'sanctuary', cells: Array.from({ length: 65 }, (_, i) => i) })).toThrow(/64/);
    expect(sim.checkpoint()).toEqual(before);
  });
  it('blocks movement across edited rocks, enforces the rock count and removes collisions with the rock', () => {
    const sim = new Simulation(recipe()); clearPlants(sim);
    sim.applyHabitat({ tool: 'rock', cells: [22] });
    expect(sim.world.move({ x: 12, y: 60 }, { x: 160, y: 0 }).x).toBeLessThan(50);
    sim.applyHabitat({ tool: 'remove-rock', cells: [22] });
    expect(sim.world.move({ x: 12, y: 60 }, { x: 160, y: 0 }).x).toBeGreaterThan(100);
    sim.applyHabitat({ tool: 'rock', cells: Array.from({ length: 64 }, (_, i) => i) });
    expect(() => sim.applyHabitat({ tool: 'rock', cells: Array.from({ length: 17 }, (_, i) => i + 64) })).toThrow(/80 rocks/);
    expect(sim.world.obstacles.length).toBe(64);
  });
  it('counts introductions apart from births, retains original founders and reproduces even a terminal edit', () => {
    const config = recipe(); config.agents.population = 1;
    const sim = new Simulation(config), founders = sim.geneticsState()!.founders;
    sim.step(3);
    sim.applyHabitat({ tool: 'introduce', species: 'forager', cells: [22] });
    sim.applyHabitat({ tool: 'sanctuary', cells: [22] });
    const added = sim.agents.at(-1)!;
    expect(added).toMatchObject({ lineageId: added.id, parentId: null, generation: 0 });
    const result = sim.result(), state = result.genetics!;
    expect(state.founders).toEqual(founders);
    expect(state.lineages.at(-1)).toMatchObject({ introduced: { tick: 3, genome: added.traits.genome } });
    expect(result.summary.counters).toMatchObject({ births: 0, introductions: 1 });
    const csv = toCSV(result).split('\r\n');
    const final = csv.at(-1)!.split(','), headers = csv[0].split(',');
    expect(final[headers.indexOf('introductions')]).toBe('1');
    expect(final[headers.indexOf('population')]).toBe('2');
    expect(buildLineageSummaries(sim.agents, state.lineages, founders)).toHaveLength(2);
    const imported = parseExperiment(JSON.stringify(result)).result!;
    const replay = runExperiment(imported.config, imported.ticks, imported.commands);
    expect({ ...replay, createdAt: imported.createdAt }).toEqual(imported);
    imported.commands.pop(); imported.commands.pop();
    expect(() => parseExperiment(JSON.stringify(imported))).toThrow(/introductions/);
  });
  it.each([0, 150])('filters protected prey and refuses a cached attack after marking a sanctuary at tick %i', startTick => {
    const config = recipe();
    config.agents.population = startTick ? 0 : 2; config.agents.hunterRatio = .5;
    if (startTick) config.seed = 24;
    config.controllers.forager = { id: 'idle', parameters: {} };
    config.controllers.hunter = { id: 'predator', parameters: {} };
    const idle: AgentController = { id: 'idle', version: '1', decide: () => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting' }) };
    const predator: AgentController = { id: 'predator', version: '1', decide: obs => ({ steering: { x: 0, y: 0 }, throttle: 0, behavior: 'hunting', attack: obs.prey[0]?.id }) };
    const sim = new Simulation(config, [idle, predator, { ...idle, id: 'cooperative' }, { ...idle, id: 'random' }]);
    if (startTick) {
      sim.step(startTick);
      expect(sim.environment.reading).toMatchObject({ dryStage:'peak', dryRegion:'northwest' });
      sim.applyHabitat({ tool:'introduce', species:'forager', cells:[22] });
      sim.applyHabitat({ tool:'introduce', species:'hunter', cells:[22] });
    }
    const [prey, hunter] = sim.agents;
    for (const a of sim.agents) Object.assign(a, { x: 60, y: 60 });
    sim.step();
    expect(prey.health).toBe(28);
    hunter.cooldown = 0;
    sim.applyHabitat({ tool: 'sanctuary', cells: [22] });
    expect(sim.observe(hunter).prey).toEqual([]);
    sim.step(); expect(prey.health).toBe(28);
    sim.applyHabitat({ tool: 'erase-sanctuary', cells: [22] });
    expect(sim.observe(hunter).prey.map(a => a.id)).toContain(prey.id);
    sim.step();
    expect(sim.counters.predation).toBe(1);
    sim.applyHabitat({ tool: 'introduce', species: 'forager', cells: [22] });
    sim.applyHabitat({ tool: 'sanctuary', cells: [22] });
    sim.agents.at(-1)!.energy = .001; sim.applyEnvironment({ metabolism: 10 }); sim.step();
    expect(sim.counters.starvation).toBe(1);
  });
  it('undoes and redoes the entire state, discards abandoned redo and closes history across ticks', () => {
    let sim = new Simulation(recipe()); sim.step(2);
    const history = new PausedHabitatHistory(), before = sim.checkpoint();
    history.apply(sim, { tool: 'introduce', species: 'forager', cells: [22] });
    const after = sim.checkpoint();
    sim = history.undo(sim); expect(sim.checkpoint()).toEqual(before);
    sim = history.redo(sim); expect(sim.checkpoint()).toEqual(after);
    sim = history.undo(sim);
    history.environment(sim, { regeneration: 4 }); expect(history.canRedo).toBe(false);
    sim.step();
    expect(() => history.undo(sim)).toThrow(/No edit/);
  });
});
