import { Random } from './Random';
import { SpatialIndex } from './SpatialIndex';
import type { Agent, ExperimentConfig, Food, Obstacle, Vec2 } from './types';
import { hypot } from './math';
import { cellAt, generateTerrain, movementFactor, terrainAt, waterContact, type GeneratedTerrain } from './Terrain';

const DIAGONAL = Math.SQRT1_2;
const PROBES = [[1, 0], [DIAGONAL, DIAGONAL], [0, 1], [-DIAGONAL, DIAGONAL], [-1, 0], [-DIAGONAL, -DIAGONAL], [0, -1], [DIAGONAL, -DIAGONAL]];

export class World {
  agents: Agent[] = [];
  private resources: Food[] = [];
  private readonly foodById = new Map<number, Food>();
  get food(): readonly Food[] { return this.resources; }
  set food(items: Food[]) {
    this.resources = items;
    this.foodById.clear();
    for (const item of items) this.foodById.set(item.id, item);
    this.foodIndex.rebuild(items);
  }
  foodWithId(id: number): Food | undefined { return this.foodById.get(id); }
  terrain?: GeneratedTerrain;
  nextFoodId = 0;
  nextObstacleId = 0;
  private sanctuary = new Set<number>();
  restoreTerrain(terrain: GeneratedTerrain | undefined, perception: number): void {
    this.terrain = terrain;
    this.sanctuary = new Set(terrain?.sanctuary);
    this.spawnRange = Math.min(100, perception) * .6;
  }
  protectedFromHunting(point: Vec2): boolean {
    return this.sanctuary.size > 0 && !!this.terrain && this.sanctuary.has(cellAt(this.terrain, point.x, point.y));
  }
  private spawnRange = 0;
  obstacles: Obstacle[] = [];
  readonly agentIndex = new SpatialIndex<Agent>(80);
  readonly foodIndex = new SpatialIndex<Food>(80);
  readonly obstacleIndex = new SpatialIndex<Obstacle>(80);
  constructor(readonly width: number, readonly height: number) {}
  initialize(config: ExperimentConfig, random: Random): void {
    if (config.world.habitat) {
      this.initializeHabitat(config);
      return;
    }
    for (let i = 0; i < config.world.obstacles; i++) {
      const radius = random.range(16, 36) * Math.min(1, Math.min(this.width, this.height) / 400);
      for (let attempt = 0; attempt < 40; attempt++) {
        const point = { x: random.range(radius + 20, this.width - radius - 20), y: random.range(radius + 20, this.height - radius - 20) };
        if (this.obstacles.every(o => hypot(o.x - point.x, o.y - point.y) > o.radius + radius + 22)) {
          this.obstacles.push({ ...point, id: i, radius }); break;
        }
      }
    }
    this.obstacleIndex.rebuild(this.obstacles);
    const food: Food[] = [];
    for (let i = 0; i < config.resources.count; i++) {
      const point = this.freePosition(random);
      food.push({ ...point, id: i, capacity: config.resources.capacity, amount: config.resources.capacity * random.range(0.5, 1) });
    }
    this.food = food;
    this.nextFoodId = food.length;
    this.nextObstacleId = (this.obstacles.at(-1)?.id ?? -1) + 1;
  }
  private initializeHabitat(config: ExperimentConfig): void {
    const t = this.terrain = generateTerrain(config);
    const rocks = new Random(config.seed ^ 0xb41c3e17), sources = new Random(config.seed ^ 0x5e7a4130);
    const cw = t.width / t.cols, ch = t.height / t.rows;
    this.spawnRange = Math.min(100, config.agents.perception) * .6;
    // Rocks sit at grid vertices surrounded by land. Keeping their radius below
    // half a cell minus clearance leaves every connected centre-to-centre path open.
    for (let i = 0; i < config.world.obstacles; i++) {
      const radius = rocks.range(.25, .48) * Math.min(cw, ch) - 2;
      for (let attempt = 0; attempt < 32; attempt++) {
        const col = 1 + Math.floor(rocks.next() * (t.cols - 1)), row = 1 + Math.floor(rocks.next() * (t.rows - 1));
        if ([0, -1, -t.cols, -t.cols - 1].some(offset => t.cells[row * t.cols + col + offset] === 'water')) continue;
        const x = col * cw, y = row * ch, r = Math.min(radius, Math.min(cw, ch) * .5 - 6);
        if (this.obstacles.every(o => hypot(x - o.x, y - o.y) > o.radius + r + 12)) {
          this.obstacles.push({ id: i, x, y, radius: r }); break;
        }
      }
    }
    this.obstacleIndex.rebuild(this.obstacles);
    const fertile: number[] = [], land: number[] = [];
    for (let i = 0; i < t.cells.length; i++) {
      if (t.cells[i] === 'water') continue;
      land.push(i);
      if (t.cells[i] === 'fertile') fertile.push(i);
    }
    if (!land.length) throw new Error('Generated habitat contains no accessible ground.');
    const sites: Food[] = [];
    const count = t.biome === 'drylands' ? Math.ceil(config.resources.count * .4) : config.resources.count;
    for (let i = 0; i < count; i++) {
      const pool = fertile.length && (t.biome !== 'meadow' || sources.next() < .85) ? fertile : land;
      const index = pool[Math.floor(sources.next() * pool.length)];
      const centre = { x: (index % t.cols + .5) * cw, y: (Math.floor(index / t.cols) + .5) * ch };
      const jitter = { x: centre.x + sources.range(-.21, .21) * cw, y: centre.y + sources.range(-.21, .21) * ch };
      const point = this.clear(jitter) ? jitter : centre;
      if (!this.clear(point)) throw new Error('Food placement failed habitat clearance. Choose another recipe.');
      // One-based identities distinguish resources from zero-based array offsets.
      sites.push({ id: i + 1, ...point, capacity: config.resources.capacity, amount: config.resources.capacity * sources.range(.5, 1) });
    }
    this.food = sites;
    this.nextFoodId = sites.length + 1;
    this.nextObstacleId = (this.obstacles.at(-1)?.id ?? -1) + 1;
  }
  clear(p: Vec2): boolean {
    return p.x >= 5 && p.y >= 5 && p.x <= this.width - 5 && p.y <= this.height - 5
      && (!this.terrain || waterContact(this.terrain, p, 0, 0, 5) === 1)
      && this.obstacleIndex.query(p.x, p.y, 45).every(o => hypot(o.x - p.x, o.y - p.y) >= o.radius + 6);
  }
  regenerationFactor(food: Food): number {
    const t = this.terrain;
    if (!t) return 1;
    if (t.biome === 'drylands') return .45;
    return terrainAt(t, food.x, food.y) === 'fertile' ? 1.25 : 1;
  }
  terrainObservation(position: Vec2, perception: number) {
    if (!this.terrain) return undefined;
    const range = Math.min(perception, 24);
    return { ground: terrainAt(this.terrain, position.x, position.y), probes: PROBES.map(([x, y]) => {
      const dx = x * range, dy = y * range;
      const available = position.x + dx >= 4 && position.x + dx <= this.width - 4 && position.y + dy >= 4 && position.y + dy <= this.height - 4
        && waterContact(this.terrain!, position, dx, dy) === 1;
      return { x, y, available };
    }) };
  }
  freePosition(random: Random, near?: Vec2): Vec2 {
    if (this.terrain) {
      if (!near && !this.food.length) {
        const t = this.terrain, start = Math.floor(random.next() * t.cells.length);
        for (let i = 0; i < t.cells.length; i++) {
          const cell = (start + i) % t.cells.length;
          const point = { x: (cell % t.cols + .5) * t.width / t.cols, y: (Math.floor(cell / t.cols) + .5) * t.height / t.rows };
          if (this.clear(point)) return point;
        }
        throw new Error('No open ground for a creature. Paint dry ground or remove a rock first.');
      }
      const anchor = near ?? this.food[Math.floor(random.next() * this.food.length)];
      const range = near ? 15 : this.spawnRange;
      for (let attempt = 0; attempt < 24; attempt++) {
        const dx = random.range(-range, range), dy = random.range(-range, range);
        const point = { x: anchor.x + dx, y: anchor.y + dy };
        if (this.clear(point) && this.pathFraction(anchor, point.x, point.y) === 1) return point;
      }
      // Existing agents can stand four units from water. Their own legal
      // position is a safe fallback for a birth beside a narrow crossing.
      return { x: anchor.x, y: anchor.y };
    }
    for (let attempt = 0; attempt < 100; attempt++) {
      const p = near && attempt < 30
        ? { x: Math.max(5, Math.min(this.width - 5, near.x + random.range(-15, 15))), y: Math.max(5, Math.min(this.height - 5, near.y + random.range(-15, 15))) }
        : { x: random.range(5, this.width - 5), y: random.range(5, this.height - 5) };
      if (this.obstacleIndex.query(p.x, p.y, 45).every(o => hypot(p.x - o.x, p.y - o.y) >= o.radius + 6)) return p;
    }
    // Boundary strip stays clear because obstacle placement reserves a margin.
    return { x: 5, y: random.range(5, this.height - 5) };
  }
  /** Sweep the whole movement segment; endpoint projection can tunnel through circles. */
  move(from: Vec2, delta: Vec2): Vec2 {
    const speed = this.terrain ? movementFactor(terrainAt(this.terrain, from.x, from.y)) : 1;
    const endX = Math.max(4, Math.min(this.width - 4, from.x + delta.x * speed));
    const endY = Math.max(4, Math.min(this.height - 4, from.y + delta.y * speed));
    const fraction = this.pathFraction(from, endX, endY);
    return { x: from.x + (endX - from.x) * fraction, y: from.y + (endY - from.y) * fraction };
  }
  private pathFraction(from: Vec2, endX: number, endY: number): number {
    const dx = endX - from.x, dy = endY - from.y, lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) return 1;
    const length = Math.sqrt(lengthSquared);
    let fraction = this.terrain ? waterContact(this.terrain, from, dx, dy) : 1;
    if (fraction < 1) fraction = Math.max(0, fraction - 1e-7 / length);
    // Generated circles have radius <=36; include their four-unit agent clearance.
    const nearby = this.obstacleIndex.query((from.x + endX) / 2, (from.y + endY) / 2, length / 2 + 40);
    for (const obstacle of nearby) {
      const ox = from.x - obstacle.x, oy = from.y - obstacle.y;
      const approach = ox * dx + oy * dy;
      if (approach >= 0) continue;
      const clearance = obstacle.radius + 4;
      const outside = ox * ox + oy * oy - clearance * clearance;
      const discriminant = approach * approach - lengthSquared * outside;
      if (discriminant < 0) continue;
      const contact = (-approach - Math.sqrt(discriminant)) / lengthSquared;
      if (contact >= 0 && contact <= fraction) fraction = Math.max(0, contact - 1e-7 / length);
    }
    return fraction;
  }
}
