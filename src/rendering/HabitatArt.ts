import type { GeneratedTerrain, TerrainKind } from '../engine/Terrain';
import type { Food, Obstacle } from '../engine/types';

// All pigment, hatching and blade placement use this stateless visual hash.
// Redrawing a map consumes neither ecological nor genetic random numbers.
export function pigment(seed: number, index: number): number {
  let value = (seed ^ Math.imul(index + 1, 0x45d9f3b)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

const PAINT = {
  meadow: { grass: '#b0c786', fertile: '#84ae72', rough: '#b7a991', shallow: '#8bc1aa', water: '#507f85' },
  drylands: { grass: '#dfb67a', fertile: '#9baf76', rough: '#c39670', shallow: '#9fc6ac', water: '#56898c' },
  wetlands: { grass: '#b5c491', fertile: '#9bb67a', rough: '#aca796', shallow: '#97c7b6', water: '#639c9f' },
};

const TAU = 2 * Math.PI;
type Ink = CanvasRenderingContext2D;

function ellipse(c: Ink, x: number, y: number, rx: number, ry: number, angle: number, color: string) {
  c.beginPath(); c.ellipse(x, y, rx, ry, angle, 0, TAU); c.fillStyle = color; c.fill();
}

function grass(c: Ink, x: number, y: number, scale: number, ink: string) {
  c.beginPath();
  c.moveTo(x - 4 * scale, y - 2 * scale);
  c.quadraticCurveTo(x - scale, y - scale, x, y);
  c.quadraticCurveTo(x, y - 3 * scale, x - scale, y - 5 * scale);
  c.moveTo(x, y); c.quadraticCurveTo(x + scale, y - 3 * scale, x + 3 * scale, y - 4 * scale);
  c.strokeStyle = ink; c.lineWidth = Math.max(.7, scale * .8); c.stroke();
}

function ripples(c: Ink, x: number, y: number, size: number) {
  c.lineWidth = .9; c.strokeStyle = '#e1f1d57c'; c.beginPath();
  c.moveTo(x - size, y); c.quadraticCurveTo(x, y + 1.8, x + size, y - .3);
  c.moveTo(x + size * .3, y + 3); c.lineTo(x + size, y + 3); c.stroke();
}

function groundMark(c: Ink, kind: TerrainKind, x: number, y: number, strength: number, dry: boolean) {
  if (kind === 'water' || kind === 'shallow') { ripples(c, x, y, 2 + strength * 5); return; }
  if (kind === 'rough') {
    ellipse(c, x, y, 1 + strength * 2.2, .8 + strength, -.3, dry ? '#97745580' : '#777e6d80');
    c.fillStyle = '#e4dbc070'; c.fillRect(x - 1.4, y - 1.2, 2.4, .8);
    return;
  }
  grass(c, x, y, .5 + strength * .7, dry ? '#86784e83' : '#5b805d87');
  if (kind === 'fertile' && strength > .77) {
    ellipse(c, x + 2, y - 4, 1.45, 1, -.2, '#f5dfa2');
    ellipse(c, x - 3, y - 2, 1.25, 1, -.4, '#f5dfa2');
  }
}

/** Round only the pigment boundary between passable vegetation/stone patches.
 * The square cells used for deep-water collision are overpainted exactly. */
function paintPatch(c: Ink, terrain: GeneratedTerrain, kind: TerrainKind, ink: string) {
  const { width, height, cols, rows, cells } = terrain;
  const dx = width / cols, dy = height / rows;
  const radius = Math.min(dx, dy) * .47;
  const has = (x: number, y: number) => cells[Math.max(0, Math.min(cols - 1, x)) + cols * Math.max(0, Math.min(rows - 1, y))] === kind;
  c.fillStyle = ink; c.beginPath();
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * dx, y = row * dy, right = x + dx + .12, bottom = y + dy + .12;
      const w = has(col - 1, row), n = has(col, row - 1), e = has(col + 1, row), s = has(col, row + 1);
      if (has(col, row)) {
        const nw = !w && !n ? radius : 0, ne = !n && !e ? radius : 0;
        const se = !e && !s ? radius : 0, sw = !s && !w ? radius : 0;
        c.moveTo(x + nw, y); c.lineTo(right - ne, y); c.quadraticCurveTo(right, y, right, y + ne);
        c.lineTo(right, bottom - se); c.quadraticCurveTo(right, bottom, right - se, bottom);
        c.lineTo(x + sw, bottom); c.quadraticCurveTo(x, bottom, x, bottom - sw);
        c.lineTo(x, y + nw); c.quadraticCurveTo(x, y, x + nw, y); c.closePath();
      } else {
        // Fill concave notches where the patch wraps around three adjacent cells.
        if (n && w && has(col - 1, row - 1)) {
          c.moveTo(x, y); c.lineTo(x + radius, y); c.quadraticCurveTo(x, y, x, y + radius); c.closePath();
        }
        if (n && e && has(col + 1, row - 1)) {
          c.moveTo(right, y); c.lineTo(right, y + radius); c.quadraticCurveTo(right, y, right - radius, y); c.closePath();
        }
        if (s && e && has(col + 1, row + 1)) {
          c.moveTo(right, bottom); c.lineTo(right - radius, bottom); c.quadraticCurveTo(right, bottom, right, bottom - radius); c.closePath();
        }
        if (s && w && has(col - 1, row + 1)) {
          c.moveTo(x, bottom); c.lineTo(x, bottom - radius); c.quadraticCurveTo(x, bottom, x + radius, bottom); c.closePath();
        }
      }
    }
  }
  c.fill();
}

/**
 * Rasterized once per terrain revision. Edges follow the actual collision cells.
 * Adjacent tiles share base paint and a continuous wash across their boundaries.
 */
export function paintTerrain(terrain: GeneratedTerrain, obstacles: readonly Obstacle[]): HTMLCanvasElement {
  const { width, height, cols, rows, cells, biome, seed } = terrain;
  const sheet = document.createElement('canvas');
  const scale = Math.min(1.5, 2048 / Math.max(width, height));
  sheet.width = Math.max(1, Math.round(width * scale));
  sheet.height = Math.max(1, Math.round(height * scale));
  const c = sheet.getContext('2d', { alpha: false });
  if (!c) throw new Error('Canvas 2D is required to paint habitat.');
  c.scale(sheet.width / width, sheet.height / height);
  const dx = width / cols, dy = height / rows, palette = PAINT[biome];
  c.fillStyle = palette.grass; c.fillRect(0, 0, width, height);
  paintPatch(c, terrain, 'fertile', palette.fertile);
  paintPatch(c, terrain, 'rough', palette.rough);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const index = row * cols + col, kind = cells[index];
      if (kind !== 'water' && kind !== 'shallow') continue;
      c.fillStyle = palette[kind]; c.fillRect(col * dx, row * dy, dx + .25, dy + .25);
    }
  }

  // Large, soft pigment pools cross cell boundaries and leave quieter spaces.
  for (let i = 0; i < 38; i++) {
    const n = i * 5;
    const x = pigment(seed, n) * width, y = pigment(seed, n + 1) * height;
    const breadth = (25 + 70 * pigment(seed, n + 2)) * Math.min(1.8, width / 700);
    const wash = c.createRadialGradient(x, y, 0, x, y, breadth);
    wash.addColorStop(0, i % 3 ? '#ffefb74a' : '#355f5542'); wash.addColorStop(1, '#f7d99400');
    c.fillStyle = wash; c.fillRect(x - breadth, y - breadth, breadth * 2, breadth * 2);
  }

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const index = row * cols + col, kind = cells[index], x = col * dx, y = row * dy;
      const wet = kind === 'water' || kind === 'shallow';
      if (wet) {
        const shore = (other: TerrainKind | undefined) => other && other !== 'water' && other !== 'shallow';
        c.fillStyle = '#dddbad';
        const lip = Math.min(2, dx * .09, dy * .09);
        if (col > 0 && shore(cells[index - 1])) c.fillRect(x, y, lip, dy);
        if (col + 1 < cols && shore(cells[index + 1])) c.fillRect(x + dx - lip, y, lip, dy);
        if (row > 0 && shore(cells[index - cols])) c.fillRect(x, y, dx, lip);
        if (row + 1 < rows && shore(cells[index + cols])) c.fillRect(x, y + dy - lip, dx, lip);
      }
      const cluster = pigment(seed ^ 0x4eab9c, Math.floor(col / 3) + cols * Math.floor(row / 3));
      const density = (kind === 'fertile' ? 1 / 155 : kind === 'rough' ? 1 / 170 : wet ? 1 / 455 : 1 / 360) * (.45 + cluster);
      const expected = dx * dy * density;
      const count = Math.min(14, Math.floor(expected + pigment(seed ^ 0x83ea, index)));
      for (let k = 0; k < count; k++) {
        const key = (index * 15 + k) * 3, decorativeSeed = seed ^ 0x26db8a;
        const px = x + (.06 + .88 * pigment(decorativeSeed, key)) * dx;
        const py = y + (.12 + .82 * pigment(decorativeSeed, key + 1)) * dy;
        const strength = pigment(decorativeSeed, key + 2);
        groundMark(c, kind, px, py, strength, biome === 'drylands');
        if (kind === 'fertile' && strength > .87) {
          // Wildflower heads grow only on the map's fertile patches. The larger,
          // red-berried sprigs above this ground layer are edible food sites.
          grass(c, px + 2, py + 1.6, 1.2, '#58744b');
          ellipse(c, px + 1.1, py - 4.6, 1.65, 1.2, -.3, '#f9e6a2');
          ellipse(c, px + 4.6, py - 2.4, 1.35, 1, -.3, '#f5d583');
        }
      }
    }
  }
  const wash = c.createLinearGradient(0, 0, width, height);
  wash.addColorStop(0, '#f9edbc28'); wash.addColorStop(.55, '#f8ebbc00'); wash.addColorStop(1, '#34544817');
  c.fillStyle = wash; c.fillRect(0, 0, width, height);
  if (terrain.sanctuary?.length) {
    const marked = new Set(terrain.sanctuary);
    c.fillStyle = '#f7dc8645';
    c.strokeStyle = '#6c4d20';
    c.lineWidth = 1.5;
    c.setLineDash([4, 3]);
    c.beginPath();
    for (const cell of marked) {
      const col = cell % cols, x = col * dx, y = Math.floor(cell / cols) * dy;
      c.fillRect(x, y, dx, dy);
      if (!col || !marked.has(cell - 1)) { c.moveTo(x + 1, y); c.lineTo(x + 1, y + dy); }
      if (col === cols - 1 || !marked.has(cell + 1)) { c.moveTo(x + dx - 1, y); c.lineTo(x + dx - 1, y + dy); }
      if (!marked.has(cell - cols)) { c.moveTo(x, y + 1); c.lineTo(x + dx, y + 1); }
      if (!marked.has(cell + cols)) { c.moveTo(x, y + dy - 1); c.lineTo(x + dx, y + dy - 1); }
    }
    c.stroke();
    c.setLineDash([]);
  }
  for (const obstacle of obstacles) drawStone(c, obstacle, seed);
  return sheet;
}

/** Legacy lab disks remain available on experiments without a habitat recipe. */
export function drawStone(c: Ink, o: Obstacle, seed: number) {
  const { x, y, radius: r } = o;
  const phase = pigment(seed, o.id) * .55;
  const vertices = Array.from({ length: 8 }, (_, i) => {
    const a = i * TAU / 8 + phase, radius = r * (.86 + .13 * pigment(seed ^ o.id, i));
    return [x + Math.cos(a) * radius, y + Math.sin(a) * radius];
  });
  ellipse(c, x + r * .07, y + r * .17, r * .98, r * .89, 0, '#41543d3f');
  const face = (points: number[][], color: string) => {
    c.beginPath(); c.moveTo(points[0][0], points[0][1]); for (const p of points.slice(1)) c.lineTo(p[0], p[1]);
    c.closePath(); c.fillStyle = color; c.fill();
  };
  face(vertices, '#77877b');
  const ridge = [x - r * .17, y - r * .18], lip = [x + r * .42, y - r * .23];
  face([vertices[3], vertices[4], vertices[5], vertices[6], ridge], '#aeb8a0');
  face([ridge, vertices[6], vertices[7], lip], '#c9cbb0');
  face([ridge, lip, vertices[0], vertices[1], vertices[2]], '#829185');
  c.beginPath(); c.moveTo(...ridge as [number, number]); c.lineTo(...lip as [number, number]);
  c.strokeStyle = '#e0dcbf'; c.lineWidth = 1; c.stroke();
}

export function drawBerrySprig(c: Ink, food: Food) {
  const amount = Math.max(0, Math.min(1, food.amount / food.capacity));
  const x = food.x, y = food.y, size = 2.1 + 3.5 * Math.sqrt(amount);
  ellipse(c, x + 1, y + size * .4, size * 1.2, size * .64, -.1, '#48573136');
  for (let i = 0; i < 5; i++) {
    const angle = i * TAU / 5 + food.id * .76;
    ellipse(c, x + Math.cos(angle) * size * .44, y + Math.sin(angle) * size * .4,
      size * .83, size * .43, angle, i % 2 ? '#426848' : '#61834d');
  }
  if (amount > .08) {
    const r = 1 + Math.sqrt(amount) * 1.25;
    ellipse(c, x - size * .27, y - size * .15, r, r, 0, '#ad4f39');
    ellipse(c, x + size * .3, y + size * .14, r, r, 0, '#d7884f');
    ellipse(c, x - size * .35, y - size * .3, r * .38, r * .38, 0, '#f9d991');
  }
}
