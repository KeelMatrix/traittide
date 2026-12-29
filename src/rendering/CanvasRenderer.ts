import type { Agent, SimulationSnapshot, Species, Vec2 } from '../engine/types';
import { Camera } from './Camera';
import type { GeneratedTerrain } from '../engine/Terrain';
import { drawBerrySprig, drawStone, paintTerrain } from './HabitatArt';
import { drawAnimal, drawWorldEvents } from './CreatureArt';

export interface RenderOptions {
  trails: boolean;
  perception: boolean;
  grid: boolean;
  labels: boolean;
  names?: readonly { id: number; name: string }[];
  selectedId: number | null;
  highlightedLineageId?: number | null;
  follow: boolean;
  paused?: boolean;
  batchRunning?: boolean;
  terrain?: GeneratedTerrain | null;
  reducedMotion?: boolean;
  markEdiblePlants?: boolean;
  recordedPlace?: Vec2 | null;
  brush?: { cells: readonly number[]; rejected: boolean };
}

interface Pose extends Vec2 { angle: number }
interface InterpolatedAgent { previous: Pose; current: Pose; displayed: Agent }

const COLORS: Record<Species, string> = {
  forager: '#b2ed81',
  cooperator: '#69c7bc',
  hunter: '#f2927e',
  random: '#b3a2e3',
};
const SPECIES: Species[] = ['forager', 'cooperator', 'hunter', 'random'];
const TAU = Math.PI * 2;

export class CanvasRenderer {
  readonly camera = new Camera();
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private readonly trails = new Map<number, Vec2[]>();
  private lastTrailTick = -1;
  private interpolation = new Map<number, InterpolatedAgent>();
  private displayedAgents: Agent[] = [];
  private lastSnapshotTick = -1;
  private lastSnapshot?: SimulationSnapshot;
  private lastSnapshotAt = 0;
  private interpolationDuration = 0;
  private worldKey = '';
  private landscape?: { terrain: GeneratedTerrain; revision: number; sheet: HTMLCanvasElement };
  private followedId: number | null = null;
  private left = 0;
  private top = 0;
  private right = 0;
  private bottom = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('TraitTide requires Canvas 2D support.');
    this.ctx = context;
  }

  resize(width: number, height: number, dpr = window.devicePixelRatio || 1): void {
    this.dpr = Math.max(1, Math.min(3, dpr));
    this.camera.resize(width, height);
    this.canvas.width = Math.round(this.camera.width * this.dpr);
    this.canvas.height = Math.round(this.camera.height * this.dpr);
    this.canvas.style.width = `${this.camera.width}px`;
    this.canvas.style.height = `${this.camera.height}px`;
  }

  fit(snapshot: SimulationSnapshot): void {
    const { width, height } = snapshot.config.world;
    this.camera.fit(width, height);
    if (snapshot.terrainId) this.camera.zoom = Math.min(this.camera.width / width, this.camera.height / height);
  }

  clearTrails(): void {
    this.trails.clear();
    this.lastTrailTick = -1;
  }

  reset(): void {
    this.clearTrails();
    this.interpolation.clear();
    this.displayedAgents = [];
    this.lastSnapshotTick = -1;
    this.lastSnapshot = undefined;
    this.lastSnapshotAt = 0;
    this.interpolationDuration = 0;
    this.landscape = undefined;
    this.followedId = null;
  }

  pick(screenX: number, screenY: number, snapshot: SimulationSnapshot): number | null {
    const point = this.camera.screenToWorld(screenX, screenY);
    let bestId: number | null = null;
    let bestDistance = (Math.max(9, 13 / this.camera.zoom)) ** 2;
    for (const agent of this.lastSnapshotTick >= 0 ? this.displayedAgents : snapshot.agents) {
      const distance = (agent.x - point.x) ** 2 + (agent.y - point.y) ** 2;
      if (distance <= bestDistance) {
        bestId = agent.id;
        bestDistance = distance;
      }
    }
    return bestId;
  }

  render(snapshot: SimulationSnapshot, options: RenderOptions, now = performance.now()): void {
    const { ctx, camera } = this;
    const { width, height } = snapshot.config.world;
    const key = options.terrain?.id ?? `${snapshot.config.seed}:${width}:${height}`;
    if (key !== this.worldKey || snapshot.tick < this.lastSnapshotTick) this.reset();
    this.worldKey = key;
    snapshot = { ...snapshot, agents: this.interpolate(snapshot, options, now) };
    this.sampleTrails(snapshot);
    const selected = options.selectedId === null ? undefined : snapshot.agents.find(agent => agent.id === options.selectedId);
    if (options.follow && selected) {
      if (options.terrain) {
        if (this.followedId !== selected.id) camera.zoom = Math.max(camera.zoom, 1.65);
        const marginX = Math.min(width / 2, camera.width / (2 * camera.zoom));
        const marginY = Math.min(height / 2, camera.height / (2 * camera.zoom));
        camera.x = Math.max(marginX, Math.min(width - marginX, selected.x));
        camera.y = Math.max(marginY, Math.min(height - marginY, selected.y));
      } else { camera.x = selected.x; camera.y = selected.y; }
      this.followedId = selected.id;
    } else this.followedId = null;
    const start = camera.screenToWorld(0, 0);
    const end = camera.screenToWorld(camera.width, camera.height);
    this.left = start.x;
    this.top = start.y;
    this.right = end.x;
    this.bottom = end.y;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = options.terrain ? '#35483d' : '#0d1513';
    ctx.fillRect(0, 0, camera.width, camera.height);
    ctx.save();
    ctx.translate(camera.width / 2, camera.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    ctx.fillStyle = '#101a18';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();

    if (options.terrain) {
      const revision = options.terrain.revision ?? 0;
      if (this.landscape?.terrain !== options.terrain || this.landscape.revision !== revision) {
        this.landscape = { terrain: options.terrain, revision, sheet: paintTerrain(options.terrain, []) };
      }
      ctx.drawImage(this.landscape.sheet, 0, 0, width, height);
      const weather = snapshot.environment;
      if (weather.dryRegion && weather.dryStage !== 'none') {
        const rx = weather.dryRegion.endsWith('east') ? width / 2 : 0;
        const ry = weather.dryRegion.startsWith('south') ? height / 2 : 0;
        ctx.fillStyle = weather.dryStage === 'peak' ? '#b5672c38' : weather.dryStage === 'onset' ? '#b5873830' : '#79a7a432';
        ctx.fillRect(rx, ry, width / 2, height / 2);
        ctx.strokeStyle = weather.dryStage === 'recovery' ? '#447065' : '#926137';
        ctx.lineWidth = 1 / camera.zoom;
        ctx.strokeRect(rx, ry, width / 2, height / 2);
      }
      for (const rock of snapshot.obstacles) if (this.visible(rock.x, rock.y, rock.radius + 3)) drawStone(ctx, rock, options.terrain.seed);
      if (options.grid) this.drawTexture(width, height, true);
      for (const food of snapshot.food) {
        if (!this.visible(food.x, food.y, 10)) continue;
        if (options.markEdiblePlants) {
          ctx.beginPath();
          ctx.arc(food.x, food.y, 8, 0, TAU);
          ctx.strokeStyle = '#fff6cf';
          ctx.lineWidth = 3 / camera.zoom;
          ctx.stroke();
          ctx.strokeStyle = '#644332';
          ctx.lineWidth = 1.2 / camera.zoom;
          ctx.stroke();
        }
        drawBerrySprig(ctx, food);
      }
    } else {
      this.drawTexture(width, height, options.grid);
      this.drawFood(snapshot);
      this.drawObstacles(snapshot);
    }
    if (options.trails) this.drawTrails(snapshot);
    if (options.perception && selected) this.drawPerception(selected);
    this.drawAgents(snapshot, options.highlightedLineageId ?? null, options);
    if (options.terrain) drawWorldEvents(ctx, snapshot, camera.zoom, Boolean(options.reducedMotion));
    if (selected) this.drawSelection(selected);
    if (options.recordedPlace) {
      const { x, y } = options.recordedPlace, r = 8 / camera.zoom;
      ctx.beginPath();
      ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
      ctx.strokeStyle = '#f6ebc9'; ctx.lineWidth = 4 / camera.zoom; ctx.stroke();
      ctx.strokeStyle = '#704338'; ctx.lineWidth = 2 / camera.zoom; ctx.stroke();
    }
    if (options.labels) this.drawLabels(snapshot);
    if (options.names?.length) this.drawNames(snapshot, options.names);
    if (options.brush && options.terrain) {
      const { cols, rows } = options.terrain;
      const cw = width / cols, ch = height / rows;
      ctx.fillStyle = options.brush.rejected ? '#cc442866' : '#fff4bd66';
      ctx.strokeStyle = options.brush.rejected ? '#812911' : '#294939';
      ctx.lineWidth = 1.6 / camera.zoom;
      for (const cell of options.brush.cells) {
        const x = cell % cols * cw, y = Math.floor(cell / cols) * ch;
        ctx.fillRect(x, y, cw, ch);
        ctx.strokeRect(x, y, cw, ch);
      }
    }

    ctx.restore();
    ctx.strokeStyle = '#33443b';
    ctx.lineWidth = 1 / camera.zoom;
    ctx.strokeRect(0, 0, width, height);
    this.drawBoundaryMarks(width, height);
    ctx.restore();
  }

  private interpolate(snapshot: SimulationSnapshot, options: RenderOptions, now: number): Agent[] {
    if (snapshot !== this.lastSnapshot) {
      this.interpolationDuration = this.lastSnapshotTick < 0 ? 0 : Math.min(250, Math.max(16, now - this.lastSnapshotAt));
      const next = new Map<number, InterpolatedAgent>();
      for (const agent of snapshot.agents) {
        const current = { x: agent.x, y: agent.y, angle: agent.angle };
        next.set(agent.id, { previous: this.interpolation.get(agent.id)?.current ?? current, current, displayed: { ...agent } });
      }
      // Retain only living agents and two known poses; never extrapolate simulation state.
      this.interpolation = next;
      this.displayedAgents = [...next.values()].map(agent => agent.displayed);
      this.lastSnapshotTick = snapshot.tick;
      this.lastSnapshot = snapshot;
      this.lastSnapshotAt = now;
    }
    // Pausing and single-stepping reveal the exact latest state, including on resume.
    if ((options.paused && !options.batchRunning) || options.reducedMotion) this.interpolationDuration = 0;
    const fraction = this.interpolationDuration ? Math.max(0, Math.min(1, (now - this.lastSnapshotAt) / this.interpolationDuration)) : 1;
    for (const { previous, current, displayed } of this.interpolation.values()) {
      displayed.x = fraction === 1 ? current.x : previous.x + (current.x - previous.x) * fraction;
      displayed.y = fraction === 1 ? current.y : previous.y + (current.y - previous.y) * fraction;
      const turn = Math.atan2(Math.sin(current.angle - previous.angle), Math.cos(current.angle - previous.angle));
      displayed.angle = fraction === 1 ? current.angle : previous.angle + turn * fraction;
    }
    return this.displayedAgents;
  }

  private visible(x: number, y: number, radius = 12): boolean {
    return x + radius >= this.left && x - radius <= this.right && y + radius >= this.top && y - radius <= this.bottom;
  }

  private sampleTrails(snapshot: SimulationSnapshot): void {
    if (snapshot.tick === this.lastTrailTick) return;
    const living = new Set<number>();
    const jumpDistance = Math.min(snapshot.config.world.width, snapshot.config.world.height) / 3;
    for (const agent of snapshot.agents) {
      living.add(agent.id);
      let points = this.trails.get(agent.id);
      if (!points) {
        points = [];
        this.trails.set(agent.id, points);
      }
      const previous = points[points.length - 1];
      if (previous && Math.hypot(previous.x - agent.x, previous.y - agent.y) > jumpDistance) points.length = 0;
      points.push({ x: agent.x, y: agent.y });
      if (points.length > 20) points.shift();
    }
    for (const id of this.trails.keys()) if (!living.has(id)) this.trails.delete(id);
    this.lastTrailTick = snapshot.tick;
  }

  private drawTexture(width: number, height: number, grid: boolean): void {
    const { ctx, camera } = this;
    const spacing = camera.zoom < 0.3 ? 80 : 40;
    const x0 = Math.max(0, Math.ceil(this.left / spacing) * spacing);
    const y0 = Math.max(0, Math.ceil(this.top / spacing) * spacing);
    const x1 = Math.min(width, this.right);
    const y1 = Math.min(height, this.bottom);
    ctx.fillStyle = '#294036';
    const dot = 0.7 / camera.zoom;
    for (let x = x0; x <= x1; x += spacing) {
      for (let y = y0; y <= y1; y += spacing) ctx.fillRect(x - dot / 2, y - dot / 2, dot, dot);
    }
    if (!grid) return;
    const cellSize = 80;
    ctx.beginPath();
    for (let x = Math.max(0, Math.ceil(this.left / cellSize) * cellSize); x <= x1; x += cellSize) { ctx.moveTo(x, Math.max(0, this.top)); ctx.lineTo(x, y1); }
    for (let y = Math.max(0, Math.ceil(this.top / cellSize) * cellSize); y <= y1; y += cellSize) { ctx.moveTo(Math.max(0, this.left), y); ctx.lineTo(x1, y); }
    ctx.lineWidth = 0.5 / camera.zoom;
    ctx.strokeStyle = '#263a31';
    ctx.stroke();
  }

  private drawFood(snapshot: SimulationSnapshot): void {
    const { ctx } = this;
    for (const food of snapshot.food) {
      if (!this.visible(food.x, food.y, 17)) continue;
      const fullness = Math.max(0, Math.min(1, food.amount / Math.max(1, food.capacity)));
      const size = 2.2 + 3.3 * Math.sqrt(fullness);
      ctx.beginPath();
      ctx.arc(food.x, food.y, 11 + fullness * 4, 0, TAU);
      ctx.fillStyle = `rgba(101,153,71,${0.025 + fullness * 0.065})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(food.x, food.y, size, 0, TAU);
      ctx.fillStyle = fullness > 0.04 ? `rgba(113,161,78,${0.24 + fullness * 0.43})` : '#2a392a';
      ctx.fill();
      if (fullness > 0.28) {
        ctx.fillStyle = `rgba(163,204,119,${0.2 + fullness * 0.31})`;
        ctx.beginPath();
        ctx.arc(food.x - size * 0.15, food.y - size * 0.25, size * 0.32, 0, TAU);
        ctx.fill();
      }
    }
  }

  private drawObstacles(snapshot: SimulationSnapshot): void {
    const { ctx, camera } = this;
    for (const obstacle of snapshot.obstacles) {
      if (!this.visible(obstacle.x, obstacle.y, obstacle.radius + 3)) continue;
      const { x, y, radius } = obstacle;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fillStyle = '#1e2b26';
      ctx.fill();
      ctx.lineWidth = 1 / camera.zoom;
      ctx.strokeStyle = '#3a4737';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x - radius * 0.1, y - radius * 0.12, radius * 0.72, Math.PI * 0.95, Math.PI * 1.7);
      ctx.lineWidth = 1.4 / camera.zoom;
      ctx.strokeStyle = '#344335';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + radius * 0.23, y + radius * 0.2, radius * 0.21, 0, TAU);
      ctx.fillStyle = '#263329';
      ctx.fill();
    }
  }

  private drawTrails(snapshot: SimulationSnapshot): void {
    const { ctx, camera } = this;
    ctx.lineWidth = Math.max(0.8, 0.8 / camera.zoom);
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.2;
    for (const species of SPECIES) {
      ctx.beginPath();
      for (const agent of snapshot.agents) {
        if (agent.species !== species) continue;
        const points = this.trails.get(agent.id);
        if (!points || points.length < 2 || !points.some(point => this.visible(point.x, point.y))) continue;
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
        ctx.lineTo(agent.x, agent.y);
      }
      ctx.strokeStyle = COLORS[species];
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawPerception(agent: Agent): void {
    const { ctx, camera } = this;
    ctx.beginPath();
    ctx.arc(agent.x, agent.y, agent.traits.perception, 0, TAU);
    ctx.fillStyle = `${COLORS[agent.species]}08`;
    ctx.fill();
    ctx.strokeStyle = `${COLORS[agent.species]}50`;
    ctx.lineWidth = 1 / camera.zoom;
    ctx.setLineDash([4 / camera.zoom, 5 / camera.zoom]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawAgents(snapshot: SimulationSnapshot, highlightedLineageId: number | null, options: RenderOptions): void {
    const { ctx, camera } = this;
    const belongsToLineage = (agent: Agent) => agent.controller === 'heritable-forager' && agent.lineageId === highlightedLineageId;
    // Keep the normal rendering path identical; the extra pass is purely visual.
    const passes = highlightedLineageId === null ? [false] : [false, true];
    for (const highlighted of passes) {
      ctx.globalAlpha = highlightedLineageId === null || highlighted ? 1 : 0.5;
      if (options.terrain) {
        for (const agent of snapshot.agents) {
          if (!this.visible(agent.x, agent.y, Math.max(20, 19 / camera.zoom))) continue;
          if (highlightedLineageId !== null && belongsToLineage(agent) !== highlighted) continue;
          drawAnimal(ctx, agent, camera.zoom, Boolean(options.reducedMotion));
        }
        continue;
      }
      for (const species of SPECIES) {
        ctx.beginPath();
        const size = Math.max(species === 'hunter' ? 8 : 6.5, 3.7 / camera.zoom);
        for (const agent of snapshot.agents) {
          if (agent.species !== species || !this.visible(agent.x, agent.y, size)) continue;
          if (highlightedLineageId !== null && belongsToLineage(agent) !== highlighted) continue;
          const dx = Math.cos(agent.angle), dy = Math.sin(agent.angle);
          const { x, y } = agent;
          ctx.moveTo(x + dx * size, y + dy * size);
          ctx.lineTo(x - dx * size * 0.65 - dy * size * 0.58, y - dy * size * 0.65 + dx * size * 0.58);
          ctx.lineTo(x - dx * size * 0.35, y - dy * size * 0.35);
          ctx.lineTo(x - dx * size * 0.65 + dy * size * 0.58, y - dy * size * 0.65 - dx * size * 0.58);
          ctx.closePath();
        }
        ctx.fillStyle = COLORS[species];
        ctx.fill();
        ctx.lineJoin = 'round';
        ctx.lineWidth = 0.45 / camera.zoom;
        ctx.strokeStyle = `${COLORS[species]}b0`;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    if (highlightedLineageId !== null) {
      const radius = Math.max(10, 8 / camera.zoom);
      ctx.beginPath();
      for (const agent of snapshot.agents) {
        if (!belongsToLineage(agent) || !this.visible(agent.x, agent.y, radius)) continue;
        ctx.moveTo(agent.x + radius, agent.y);
        ctx.arc(agent.x, agent.y, radius, 0, TAU);
      }
      ctx.lineWidth = 1.4 / camera.zoom;
      ctx.strokeStyle = '#f1dca0';
      ctx.stroke();
    }
  }

  private drawSelection(agent: Agent): void {
    const { ctx, camera } = this;
    const radius = Math.max(13, 11 / camera.zoom);
    if (!this.visible(agent.x, agent.y, radius + 5)) return;
    ctx.beginPath();
    ctx.arc(agent.x, agent.y, radius, 0, TAU);
    ctx.lineWidth = 1.2 / camera.zoom;
    ctx.strokeStyle = this.landscape ? '#2c4435' : COLORS[agent.species];
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(agent.x, agent.y, radius + 4 / camera.zoom, 0, TAU);
    ctx.lineWidth = 0.6 / camera.zoom;
    ctx.strokeStyle = this.landscape ? '#fdf2c8' : `${COLORS[agent.species]}44`;
    ctx.stroke();
    const energy = Math.max(0, Math.min(1, agent.energy / agent.traits.maxEnergy));
    const barWidth = 22 / camera.zoom;
    const barY = agent.y + radius + 9 / camera.zoom;
    ctx.fillStyle = '#36433a';
    ctx.fillRect(agent.x - barWidth / 2, barY, barWidth, 2 / camera.zoom);
    ctx.fillStyle = COLORS[agent.species];
    ctx.fillRect(agent.x - barWidth / 2, barY, barWidth * energy, 2 / camera.zoom);
  }

  private drawLabels(snapshot: SimulationSnapshot): void {
    const { ctx, camera } = this;
    ctx.font = `${9 / camera.zoom}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = this.landscape ? '#233c31' : '#c0cbbf';
    for (const agent of snapshot.agents) {
      if (!this.visible(agent.x, agent.y, 20 / camera.zoom)) continue;
      if (this.landscape) {
        ctx.strokeStyle = '#f8efd2'; ctx.lineWidth = 2.1 / camera.zoom;
        ctx.strokeText(`#${agent.id}`, agent.x, agent.y - 12 / camera.zoom);
      }
      ctx.fillText(`#${agent.id}`, agent.x, agent.y - 12 / camera.zoom);
    }
  }

  private drawNames(snapshot: SimulationSnapshot, names: NonNullable<RenderOptions['names']>) {
    const { ctx, camera } = this;
    const { width, height } = snapshot.config.world;
    ctx.save();
    ctx.scale(1 / camera.zoom, 1 / camera.zoom);
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const left = Math.max(0, this.left) * camera.zoom, right = Math.min(width, this.right) * camera.zoom;
    if (right - left >= 56) for (const { id, name } of names) {
      const a = snapshot.agents.find(member => member.id === id);
      if (!a || !name || !this.visible(a.x, a.y, 0)) continue;
      const w = Math.min(145, right - left - 4, ctx.measureText(name).width + 16);
      const x = Math.min(right - w / 2 - 2, Math.max(left + w / 2 + 2, a.x * camera.zoom));
      const offset = 16 + 11 * camera.zoom;
      const y = a.y * camera.zoom;
      const above = y - offset >= Math.max(0, this.top) * camera.zoom + 12;
      const center = Math.min(Math.min(height, this.bottom) * camera.zoom - 12, y + (above ? -offset : offset + 7));
      ctx.fillStyle = '#203b30';
      ctx.beginPath();
      ctx.roundRect(x - w / 2, center - 11, w, 22, 7);
      ctx.fill();
      ctx.fillStyle = '#fff8de';
      ctx.fillText(name, x, center, w - 10);
    }
    ctx.restore();
  }

  private drawBoundaryMarks(width: number, height: number): void {
    const { ctx, camera } = this;
    const length = 12 / camera.zoom;
    ctx.beginPath();
    for (const [x, y, dx, dy] of [[0, 0, 1, 1], [width, 0, -1, 1], [0, height, 1, -1], [width, height, -1, -1]]) {
      ctx.moveTo(x + dx * length, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + dy * length);
    }
    ctx.strokeStyle = '#6c7b60';
    ctx.lineWidth = 1.4 / camera.zoom;
    ctx.stroke();
  }
}
