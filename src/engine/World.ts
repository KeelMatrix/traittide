import { Random } from './Random';
import { SpatialIndex } from './SpatialIndex';
import type { Agent, ExperimentConfig, Food, Obstacle, Vec2 } from './types';
import { hypot } from './math';

export class World {
  agents: Agent[] = [];
  food: Food[] = [];
  obstacles: Obstacle[] = [];
  readonly agentIndex = new SpatialIndex<Agent>(80);
  readonly foodIndex = new SpatialIndex<Food>(80);
  readonly obstacleIndex = new SpatialIndex<Obstacle>(80);
  constructor(readonly width: number, readonly height: number) {}
  initialize(config: ExperimentConfig, random: Random): void {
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
    for (let i = 0; i < config.resources.count; i++) {
      const point = this.freePosition(random);
      this.food.push({ ...point, id: i, capacity: config.resources.capacity, amount: config.resources.capacity * random.range(0.5, 1) });
    }
    this.foodIndex.rebuild(this.food);
  }
  freePosition(random: Random, near?: Vec2): Vec2 {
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
    const endX = Math.max(4, Math.min(this.width - 4, from.x + delta.x));
    const endY = Math.max(4, Math.min(this.height - 4, from.y + delta.y));
    const dx = endX - from.x, dy = endY - from.y, lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) return { x: from.x, y: from.y };
    const length = Math.sqrt(lengthSquared);
    let fraction = 1;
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
    return { x: from.x + dx * fraction, y: from.y + dy * fraction };
  }
}
