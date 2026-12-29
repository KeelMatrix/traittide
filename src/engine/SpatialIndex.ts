import type { Vec2 } from './types';

/** Stable insertion order within cells; exact radius filtering after broad phase. */
export class SpatialIndex<T extends Vec2> {
  private cells = new Map<string, T[]>();
  constructor(readonly cellSize = 64) { if (!(cellSize > 0)) throw new Error('Cell size must be positive.'); }
  rebuild(items: readonly T[]): void {
    this.cells.clear();
    for (const item of items) {
      const key = `${Math.floor(item.x / this.cellSize)},${Math.floor(item.y / this.cellSize)}`;
      const cell = this.cells.get(key);
      if (cell) cell.push(item); else this.cells.set(key, [item]);
    }
  }
  query(x: number, y: number, radius: number): T[] {
    const out: T[] = [];
    this.visit(x, y, radius, item => out.push(item));
    return out;
  }
  /** Stream dense neighborhoods without materializing every matching entity. */
  visit(x: number, y: number, radius: number, accept: (item: T, distanceSquared: number) => void): void {
    const r2 = radius * radius, s = this.cellSize;
    for (let cy = Math.floor((y - radius) / s); cy <= Math.floor((y + radius) / s); cy++) {
      for (let cx = Math.floor((x - radius) / s); cx <= Math.floor((x + radius) / s); cx++) {
        const cell = this.cells.get(`${cx},${cy}`);
        if (cell) for (const p of cell) {
          const distanceSquared = (p.x - x) ** 2 + (p.y - y) ** 2;
          if (distanceSquared <= r2) accept(p, distanceSquared);
        }
      }
    }
  }
}
