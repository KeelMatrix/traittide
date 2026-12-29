import { Random } from './Random';
import type { ExperimentConfig, Vec2 } from './types';

export const BIOMES = ['meadow', 'drylands', 'wetlands'] as const;
export type Biome = typeof BIOMES[number];
export type TerrainKind = 'grass' | 'fertile' | 'rough' | 'shallow' | 'water';
export interface HabitatRecipe { version: 1; biome: Biome }
export interface GeneratedTerrain {
  readonly version: 1; readonly biome: Biome; readonly seed: number; readonly id: string;
  readonly width: number; readonly height: number; readonly cols: number; readonly rows: number;
  readonly cells: readonly TerrainKind[];
  readonly revision?: number;
  readonly sanctuary?: readonly number[];
}

const CELL_SIZE = 24;
export function habitatCellCount({ width, height }: ExperimentConfig['world']): number {
  return Math.ceil(width / CELL_SIZE) * Math.ceil(height / CELL_SIZE);
}
export function validateHabitat(config: ExperimentConfig): void {
  const { width, height, obstacles, habitat } = config.world;
  if (config.version !== 2) throw new Error('Generated habitat recipes require configuration version 2.');
  if (!habitat || habitat.version !== 1 || !BIOMES.includes(habitat.biome)) throw new Error('Unsupported habitat generator or biome.');
  if (!Number.isInteger(config.seed) || config.seed < 0 || config.seed > 0xffff_ffff) throw new Error('Habitat seed must be an unsigned 32-bit integer.');
  if (![width, height].every(v => Number.isInteger(v) && v >= 240 && v <= 2400)) throw new Error('Habitat dimensions must be integers from 240 to 2400.');
  const cells = habitatCellCount(config.world);
  const within = (n: number, low: number, high: number) => Number.isInteger(n) && n >= low && n <= high;
  if (cells > 8192 || !within(obstacles, 0, 80) || !within(config.resources.count, 1, 1000) || !within(config.agents.population, 0, 500)) {
    throw new Error('Habitat limit: 8192 cells, 80 rocks, 1–1000 food sites and 500 initial creatures.');
  }
}

// Smooth interpolation of independent regional samples. The same lattice is
// sampled at each cell centre, giving spatial continuity without recursion.
function field(random: Random, columns: number, rows: number) {
  const samples = Array.from({ length: (columns + 1) * (rows + 1) }, random.next);
  return (x: number, y: number) => {
    const px = x * columns, py = y * rows, cx = Math.min(columns - 1, Math.floor(px)), cy = Math.min(rows - 1, Math.floor(py));
    const u = px - cx, v = py - cy, sx = u * u * (3 - 2 * u), sy = v * v * (3 - 2 * v);
    const i = cy * (columns + 1) + cx;
    const upper = samples[i] + sx * (samples[i + 1] - samples[i]);
    const lower = samples[i + columns + 1] + sx * (samples[i + columns + 2] - samples[i + columns + 1]);
    return upper + sy * (lower - upper);
  };
}

function neighbours(index: number, cols: number, rows: number): number[] {
  const at = index % cols, result: number[] = [];
  if (at > 0) result.push(index - 1);
  if (at < cols - 1) result.push(index + 1);
  if (index >= cols) result.push(index - cols);
  if (index < (rows - 1) * cols) result.push(index + cols);
  return result;
}

function connectMarsh(cells: TerrainKind[], cols: number, rows: number): void {
  // Keep the largest four-connected bank/crossing network. A cell is at
  // least 22 units wide, leaving clearance on both sides of a one-cell ford.
  const visited = new Uint8Array(cells.length);
  let largest: number[] = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === 'water' || visited[i]) continue;
    const component = [i]; visited[i] = 1;
    for (let j = 0; j < component.length; j++) for (const n of neighbours(component[j], cols, rows)) {
      if (!visited[n] && cells[n] !== 'water') { visited[n] = 1; component.push(n); }
    }
    if (component.length > largest.length) largest = component;
  }
  if (!largest.length) throw new Error('No connected wetland habitat. Choose another seed.');
  const land = new Set(largest);
  for (let i = 0; i < cells.length; i++) if (!land.has(i)) cells[i] = 'water';
  for (const i of largest) {
    if (cells[i] === 'grass' && neighbours(i, cols, rows).some(n => cells[n] === 'water' || cells[n] === 'shallow')) cells[i] = 'fertile';
  }
}

export function generateTerrain(config: ExperimentConfig): GeneratedTerrain {
  validateHabitat(config);
  const { width, height, habitat } = config.world, biome = habitat!.biome;
  const random = new Random(config.seed ^ 0x74316d70);
  const cols = Math.ceil(width / CELL_SIZE), rows = Math.ceil(height / CELL_SIZE);
  const regional = field(random, 4, 3), local = field(random, 11, 8);
  const bank = field(random, 5, 1), crossing = field(random, 1, 3);
  const centres = Array.from({ length: biome === 'drylands' ? 4 : 9 }, () => ({
    x: random.range(.08, .92), y: random.range(.08, .92), radius: random.range(.09, .16),
  }));
  const cells: TerrainKind[] = [];
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const x = (col + .5) / cols, y = (row + .5) / rows;
    const moisture = .7 * regional(x, y) + .3 * local(x, y);
    if (biome === 'wetlands') {
      const middle = .26 + .32 * bank(x, .5);
      const bankDistance = Math.min(Math.abs(y - middle), Math.abs(y - middle - .30));
      const fordDistance = Math.abs(x - (.27 + .38 * crossing(.5, y)));
      const bankWidth = .043 + .07 * moisture;
      cells.push(bankDistance <= bankWidth ? 'grass' : fordDistance <= .034 + .5 / cols || bankDistance <= bankWidth + .026 ? 'shallow' : 'water');
    } else {
      const patch = centres.some(p => ((x - p.x) / p.radius) ** 2 + ((y - p.y) / (1.3 * p.radius)) ** 2 < .48 + moisture);
      cells.push(patch ? 'fertile' : moisture < (biome === 'drylands' ? .69 : .21) ? 'rough' : 'grass');
    }
  }
  if (biome === 'wetlands') connectMarsh(cells, cols, rows);
  const key = JSON.stringify([1, biome, config.seed, width, height, config.world.obstacles, config.resources.count, config.resources.capacity, cells]);
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return Object.freeze({ version: 1, biome, seed: config.seed, width, height, cols, rows,
    cells: Object.freeze(cells), id: `hab1-${(hash >>> 0).toString(16).padStart(8, '0')}` });
}

export function cellAt(t: GeneratedTerrain, x: number, y: number): number {
  const col = Math.min(t.cols - 1, Math.max(0, Math.floor(x * t.cols / t.width)));
  const row = Math.min(t.rows - 1, Math.max(0, Math.floor(y * t.rows / t.height)));
  return row * t.cols + col;
}

export function terrainAt(t: GeneratedTerrain, x: number, y: number): TerrainKind {
  return t.cells[cellAt(t, x, y)];
}

// Sweep a square four-unit clearance hull against every water tile intersecting
// the swept bounds. Exact slab intersection covers long moves and clipped corners.
export function waterContact(t: GeneratedTerrain, from: Vec2, dx: number, dy: number, clearance = 4): number {
  const cw = t.width / t.cols, ch = t.height / t.rows;
  const left = Math.max(0, Math.floor((Math.min(from.x, from.x + dx) - clearance) / cw));
  const right = Math.min(t.cols - 1, Math.floor((Math.max(from.x, from.x + dx) + clearance) / cw));
  const top = Math.max(0, Math.floor((Math.min(from.y, from.y + dy) - clearance) / ch));
  const bottom = Math.min(t.rows - 1, Math.floor((Math.max(from.y, from.y + dy) + clearance) / ch));
  let first = 1;
  for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) {
    if (t.cells[row * t.cols + col] !== 'water') continue;
    const x0 = col * cw - clearance, x1 = (col + 1) * cw + clearance;
    const y0 = row * ch - clearance, y1 = (row + 1) * ch + clearance;
    if ((!dx && (from.x <= x0 || from.x >= x1)) || (!dy && (from.y <= y0 || from.y >= y1))) continue;
    const ax = dx ? (x0 - from.x) / dx : -Infinity, bx = dx ? (x1 - from.x) / dx : Infinity;
    const ay = dy ? (y0 - from.y) / dy : -Infinity, by = dy ? (y1 - from.y) / dy : Infinity;
    const enter = Math.max(0, Math.min(ax, bx), Math.min(ay, by)), leave = Math.min(1, Math.max(ax, bx), Math.max(ay, by));
    if (enter < leave) first = Math.min(first, enter);
  }
  return first;
}

export function movementFactor(kind: TerrainKind): number { return kind === 'rough' ? .7 : kind === 'shallow' ? .55 : 1; }
