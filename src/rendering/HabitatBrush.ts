import type { GeneratedTerrain } from '../engine/Terrain';
import type { Vec2 } from '../engine/types';

export type BrushSize = 1 | 3 | 5;
type Grid = Pick<GeneratedTerrain, 'cols' | 'rows' | 'width' | 'height'>;

export function habitatCell(grid: Grid, point: Vec2): number | null {
  if (point.x < 0 || point.y < 0 || point.x >= grid.width || point.y >= grid.height) return null;
  return Math.floor(point.y / grid.height * grid.rows) * grid.cols + Math.floor(point.x / grid.width * grid.cols);
}

export function brushCells(grid: Grid, cell: number, size: BrushSize): number[] {
  const radius = (size - 1) / 2;
  const row = Math.floor(cell / grid.cols), col = cell % grid.cols;
  const cells: number[] = [];
  for (let y = Math.max(0, row - radius); y <= Math.min(grid.rows - 1, row + radius); y++) {
    for (let x = Math.max(0, col - radius); x <= Math.min(grid.cols - 1, col + radius); x++) {
      cells.push(y * grid.cols + x);
    }
  }
  return cells;
}

/** Fill gaps between pointer samples before expanding the brush footprint. */
export function extendStroke(cells: Set<number>, grid: Grid, from: number, to: number, size: BrushSize, limit: number): boolean {
  const x = from % grid.cols, y = Math.floor(from / grid.cols);
  const dx = to % grid.cols - x, dy = Math.floor(to / grid.cols) - y;
  const steps = Math.max(1, Math.abs(dx), Math.abs(dy));
  for (let i = 0; i <= steps; i++) {
    const cell = Math.round(y + dy * i / steps) * grid.cols + Math.round(x + dx * i / steps);
    for (const index of brushCells(grid, cell, size)) {
      cells.add(index);
      if (cells.size > limit) return false;
    }
  }
  return true;
}
