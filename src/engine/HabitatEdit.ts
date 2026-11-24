import { cellAt, waterContact, type GeneratedTerrain, type TerrainKind } from './Terrain';
import { SPECIES, type ExperimentConfig, type Species, type Vec2 } from './types';
import type { World } from './World';

export const HABITAT_TOOLS = ['ground', 'water', 'crossing', 'plant', 'remove-plant', 'rock', 'remove-rock', 'introduce', 'sanctuary', 'erase-sanctuary'] as const;
export type HabitatTool = typeof HABITAT_TOOLS[number];
export interface HabitatEdit { tool: HabitatTool; cells: number[]; species?: Species }
export const MAX_BRUSH_CELLS = 64;
export const MAX_INTRODUCTIONS = 4096;

export function validateHabitatEdit(value: unknown, cellCount = 8192): HabitatEdit {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid habitat transaction.');
  const edit = value as Partial<HabitatEdit>;
  if (!edit.tool || !HABITAT_TOOLS.includes(edit.tool) || Object.keys(edit).some(key => !['tool', 'cells', 'species'].includes(key))) throw new Error('Unknown habitat tool or field.');
  if (!Array.isArray(edit.cells) || !edit.cells.length || edit.cells.length > MAX_BRUSH_CELLS) throw new Error('A gesture must cover 1–64 cells.');
  const cells = [...edit.cells];
  if (cells.some(cell => !Number.isInteger(cell) || cell < 0 || cell >= cellCount) || new Set(cells).size !== cells.length) throw new Error('Brush cells must be unique and inside the world.');
  if (edit.tool === 'introduce') {
    if (!edit.species || !SPECIES.includes(edit.species)) throw new Error('Choose a species to introduce.');
    return { tool: edit.tool, cells, species: edit.species };
  }
  if ('species' in edit) throw new Error('Only introductions can specify a species.');
  return { tool: edit.tool, cells };
}

// Resolve the complete gesture against the state at a single tick boundary.
// No allocator, random stream, index, or stored object changes during validation.
export function prepareHabitatEdit(world: World, config: ExperimentConfig, introduced: number, value: unknown, introduce: (species: Species, point: Vec2) => void) {
  const terrain = world.terrain;
  if (!terrain) throw new Error('Create a Living World to edit its habitat.');
  const edit = validateHabitatEdit(value, terrain.cells.length), { cells, tool } = edit;
  const selected = new Set(cells);
  const inBrush = (point: Vec2) => selected.has(cellAt(terrain, point.x, point.y));
  const cw = terrain.width / terrain.cols, ch = terrain.height / terrain.rows;
  const points = cells.map(cell => ({ x: (cell % terrain.cols + .5) * cw, y: (Math.floor(cell / terrain.cols) + .5) * ch }));
  const nextRevision = (terrain.revision ?? 0) + 1;
  const replaceTerrain = (map: GeneratedTerrain) => world.restoreTerrain(map, config.agents.perception);
  const same = () => { throw new Error('The selected cells already have that setting.'); };
  let apply: () => void;
  if (tool === 'ground' || tool === 'crossing' || tool === 'water') {
    const kind: TerrainKind = tool === 'ground' ? 'grass' : tool === 'crossing' ? 'shallow' : 'water';
    if (cells.every(cell => terrain.cells[cell] === kind)) same();
    const nextCells = [...terrain.cells];
    for (const cell of cells) nextCells[cell] = kind;
    const map = { ...terrain, cells: nextCells, revision: nextRevision };
    if (kind === 'water' && (world.agents.some(a => waterContact(map, a, 0, 0, 4) < 1) || world.food.some(f => waterContact(map, f, 0, 0, 5) < 1))) {
      throw new Error('Water would cover a creature or food plant. Choose clear ground.');
    }
    apply = () => replaceTerrain(map);
  } else if (tool === 'sanctuary' || tool === 'erase-sanctuary') {
    const marked = new Set(terrain.sanctuary), mark = tool === 'sanctuary';
    if (cells.every(cell => marked.has(cell) === mark)) same();
    for (const cell of cells) { if (mark) marked.add(cell); else marked.delete(cell); }
    apply = () => replaceTerrain({ ...terrain, revision: nextRevision, sanctuary: [...marked].sort((a, b) => a - b) });
  } else if (tool === 'remove-plant') {
    const remaining = world.food.filter(f => !inBrush(f));
    if (remaining.length === world.food.length) throw new Error('No food plants in the selected cells.');
    apply = () => { world.food = remaining; };
  } else if (tool === 'remove-rock') {
    const remaining = world.obstacles.filter(o => !inBrush(o));
    if (remaining.length === world.obstacles.length) throw new Error('No rock centers in the selected cells.');
    apply = () => { world.obstacles = remaining; world.obstacleIndex.rebuild(remaining); };
  } else if (tool === 'rock') {
    if (world.obstacles.length + cells.length > 80) throw new Error('A habitat can contain at most 80 rocks.');
    const radius = Math.min(10, cw * .36, ch * .36);
    const overlaps = (p: Vec2, q: Vec2, clearance: number) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 < (radius + clearance) ** 2;
    for (const p of points) {
      if (waterContact(terrain, p, 0, 0, radius) < 1 || world.obstacles.some(o => overlaps(p, o, o.radius)) ||
        world.food.some(f => overlaps(p, f, 5)) || world.agents.some(a => overlaps(p, a, 4))) throw new Error('A rock needs clear ground away from creatures, plants and other rocks.');
    }
    const rocks = points.map((point, i) => ({ ...point, id: world.nextObstacleId + i, radius }));
    apply = () => { world.obstacles.push(...rocks); world.nextObstacleId += rocks.length; world.obstacleIndex.rebuild(world.obstacles); };
  } else if (tool === 'plant') {
    if (world.food.length + cells.length > 1000) throw new Error('A habitat can contain at most 1,000 food plants.');
    if (points.some(p => !world.clear(p))) throw new Error('Food plants need traversable ground clear of rocks.');
    if (world.food.some(inBrush)) throw new Error('A selected cell already contains a food plant.');
    const plants = points.map((point, i) => ({ ...point, id: world.nextFoodId + i, amount: config.resources.capacity, capacity: config.resources.capacity }));
    apply = () => { world.food = [...world.food, ...plants]; world.nextFoodId += plants.length; };
  } else {
    if (world.agents.length + cells.length > config.simulation.maxPopulation) throw new Error('This introduction would exceed the population limit.');
    if (introduced + cells.length > MAX_INTRODUCTIONS) throw new Error('A world supports up to 4,096 lifetime introductions.');
    if (points.some(p => !world.clear(p))) throw new Error('Introduce creatures on traversable ground clear of rocks.');
    apply = () => { for (const point of points) introduce(edit.species!, point); };
  }
  return { edit, apply };
}
