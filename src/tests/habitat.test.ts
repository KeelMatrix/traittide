import { describe, expect, it } from 'vitest';
import { BIOMES, generateTerrain, terrainAt, waterContact, type Biome, type GeneratedTerrain, type TerrainKind } from '../engine/Terrain';
import { World } from '../engine/World';
import { Simulation } from '../engine/Simulation';
import { cloneConfig, DEFAULT_CONFIG, validateConfig } from '../experiments/config';
import { groundSteering } from '../agents/groundSteering';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';

function recipe(biome: Biome, seed = 0) {
  const c = cloneConfig(DEFAULT_CONFIG);
  c.version = 2;
  c.world = { width: 960, height: 576, obstacles: 6, habitat: { version: 1, biome } };
  c.seed = seed; c.agents.population = 24; c.resources.count = 64;
  c.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
  return c;
}

function connectedLand(t: GeneratedTerrain) {
  const first = t.cells.findIndex(kind => kind !== 'water'), visited = new Set([first]), queue = [first];
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i], x = cell % t.cols;
    for (const next of [x > 0 ? cell - 1 : -1, x < t.cols - 1 ? cell + 1 : -1, cell - t.cols, cell + t.cols]) {
      if (next >= 0 && next < t.cells.length && !visited.has(next) && t.cells[next] !== 'water') { visited.add(next); queue.push(next); }
    }
  }
  return visited.size;
}

describe('procedural habitats', () => {
  it.each(BIOMES)('repeats %s geometry, keeps every food and spawn on accessible land across seeds', biome => {
    const layouts = new Set<string>(), resources = new Set<string>();
    for (const seed of [0, 42, 87, 0xffff_ffff]) {
      const config = recipe(biome, seed), sim = new Simulation(config), t = sim.world.terrain!;
      expect(t).toEqual(generateTerrain(validateConfig(JSON.parse(JSON.stringify(config)))));
      layouts.add(t.cells.join('')); resources.add(JSON.stringify(sim.world.food.map(f => [f.x, f.y])));
      const passable = t.cells.filter(kind => kind !== 'water').length;
      expect(connectedLand(t)).toBe(passable);
      for (const entity of [...sim.agents, ...sim.world.food]) {
        expect(waterContact(t, entity, 0, 0, 4)).toBe(1);
        expect(sim.world.obstacles.every(o => Math.hypot(o.x - entity.x, o.y - entity.y) >= o.radius + 5)).toBe(true);
      }
      for (const agent of sim.agents) expect(sim.world.food.some(f => Math.hypot(agent.x - f.x, agent.y - f.y) < agent.traits.perception)).toBe(true);
      expect(sim.world.food.length).toBe(biome === 'drylands' ? 26 : 64);
      if (biome === 'wetlands') {
        expect(passable).toBeLessThan(t.cells.length / 2);
        expect(t.cells.filter(k => k === 'water' || k === 'shallow').length).toBeGreaterThan(t.cells.length / 2);
        expect(t.cells).toContain('shallow');
        expect(sim.world.food.every(f => terrainAt(t, f.x, f.y) === 'fertile')).toBe(true);
      } else if (biome === 'drylands') {
        expect(t.cells.filter(k => k === 'rough').length).toBeGreaterThan(t.cells.length / 4);
        expect(sim.world.regenerationFactor(sim.world.food[0])).toBe(.45);
      } else {
        expect(passable).toBe(t.cells.length);
        const patch = sim.world.food.find(f => terrainAt(t, f.x, f.y) === 'fertile')!;
        expect(sim.world.regenerationFactor(patch)).toBe(1.25);
      }
    }
    expect(layouts.size).toBe(4); expect(resources.size).toBe(4);
  });

  it('rejects unsupported generation, empty resources and excessive workloads', () => {
    const c = recipe('meadow');
    expect(() => validateConfig({ ...c, version: 1 })).toThrow(/habitat recipes require configuration version 2/);
    expect(() => validateConfig({ ...DEFAULT_CONFIG, version: 2 })).toThrow(/requires a habitat recipe/);
    for (const habitat of [null, { version: 2, biome: 'meadow' }, { version: 1, biome: 'unknown' }, { version: 1, biome: 'meadow', depth: 90 }]) {
      expect(() => validateConfig({ ...c, world: { ...c.world, habitat } })).toThrow(/habitat/);
    }
    for (const [width, height] of [[2400, 2400], [240, 200], [240.2, 240]]) {
      expect(() => validateConfig({ ...c, world: { ...c.world, width, height } })).toThrow(/abitat/);
    }
    c.resources.count = 0;
    expect(() => validateConfig(c)).toThrow(/food sites/);
  });

  it('handles smallest and largest permitted side lengths and rejects bad seeds before generation', () => {
    const c = recipe('wetlands', 0xffff_ffff);
    for (const [width, height] of [[240, 240], [2400, 240], [240, 2400]]) {
      Object.assign(c.world, { width, height });
      const t = generateTerrain(c);
      expect(t.cells.length).toBe(t.rows * t.cols);
      expect(connectedLand(t)).toBe(t.cells.filter(k => k !== 'water').length);
      expect(t.cells.filter(k => k === 'water' || k === 'shallow').length).toBeGreaterThan(t.cells.length / 2);
    }
    for (const seed of [-1, .5, 0x1_0000_0000, Infinity, NaN]) {
      expect(() => generateTerrain({ ...c, seed })).toThrow(/seed/);
    }
  });

  it('sweeps water edges and corners, passes a narrow ford, slows rough and shallow ground', () => {
    const world = new World(120, 72);
    const rows: TerrainKind[][] = [
      ['grass', 'grass', 'water', 'grass', 'grass'],
      ['grass', 'rough', 'shallow', 'grass', 'grass'],
      ['grass', 'grass', 'water', 'grass', 'grass'],
    ];
    world.terrain = { id: 'fixture', version: 1, width: 120, height: 72, cols: 5, rows: 3, cells: rows.flat(), biome: 'wetlands', seed: 0 };
    const stop = world.move({ x: 12, y: 12 }, { x: 96, y: 0 });
    expect(stop.x).toBeCloseTo(44, 5);
    expect(world.move({ x: 12, y: 36 }, { x: 96, y: 0 })).toEqual({ x: 108, y: 36 });
    expect(world.move({ x: 36, y: 36 }, { x: 10, y: 0 }).x).toBe(43);
    expect(world.move({ x: 60, y: 36 }, { x: 10, y: 0 }).x).toBe(65.5);
    const diagonal = world.move({ x: 36, y: 36 }, { x: 30, y: -30 });
    expect(diagonal.x).toBeCloseTo(44, 5);
    expect(diagonal.y).toBeCloseTo(28, 5);
    expect(waterContact(world.terrain, { x: 47, y: 12 }, 0, 0)).toBe(0);
  });

  it('observes banks locally, redirects blocked steering, leaves simulation randomness untouched', () => {
    const sim = new Simulation(recipe('wetlands')), t = sim.world.terrain!;
    const index = t.cells.findIndex((k, i) => k !== 'water' && i % t.cols < t.cols - 1 && t.cells[i + 1] === 'water');
    const agent = sim.agents[0], original = [sim.random.state, sim.geneticsRandom!.state];
    agent.x = (index % t.cols + .5) * t.width / t.cols;
    agent.y = (Math.floor(index / t.cols) + .5) * t.height / t.rows;
    const observation = sim.observe(agent);
    expect(observation.terrain!.probes).toHaveLength(8);
    expect(observation.terrain!.probes[0].available).toBe(false);
    expect(groundSteering(observation, { x: 1, y: 0 })).not.toEqual({ x: 1, y: 0 });
    expect(observation.terrain).not.toHaveProperty('cells');
    sim.snapshot(); generateTerrain(recipe('drylands', 1)); sim.result();
    expect([sim.random.state, sim.geneticsRandom!.state]).toEqual(original);
  });

  it('uses food identity for feeding and includes actual terrain, rocks, and mutable food in the fingerprint', () => {
    const c = recipe('meadow'); c.agents.population = 1;
    const sim = new Simulation(c), agent = sim.agents[0];
    const [first, second] = sim.world.food;
    Object.assign(first, { id: 734, x: agent.x, y: agent.y, amount: 24 });
    Object.assign(second, { id: 2, x: agent.x + 1, y: agent.y, amount: 20 });
    sim.world.food = [second, first];
    const before = first.amount;
    sim.step();
    expect(first.amount).toBeLessThan(before);
    expect(sim.counters.foodConsumed).toBeGreaterThan(0);
    const initial = sim.stateHash();
    first.amount = 0; expect(sim.stateHash()).not.toBe(initial);
    const afterFood = sim.stateHash(); sim.world.obstacles[0].radius++;
    expect(sim.stateHash()).not.toBe(afterFood);
    const terrain = sim.world.terrain!, afterRock = sim.stateHash();
    sim.world.terrain = { ...terrain, cells: terrain.cells.map((k, i) => i === 0 ? (k === 'rough' ? 'grass' : 'rough') : k) };
    expect(sim.stateHash()).not.toBe(afterRock);
  });
});
