import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocalObservation } from '../components/HabitatCreator';
import { Simulation } from '../engine/Simulation';
import { environmentAtTick, regionAt } from '../engine/Environment';
import { livingWorldConfig } from '../experiments/livingWorld';
import { CanvasRenderer } from '../rendering/CanvasRenderer';
import { pigment } from '../rendering/HabitatArt';
import * as habitatArt from '../rendering/HabitatArt';

// Tests the real renderer with a drawing sink. Chromium separately exercises
// the Path2D objects, pigments and pixels on the production canvas.
function surface() {
  const methods = new Map<string, unknown>();
  const context = new Proxy(Object.create(null) as Record<string, unknown>, {
    get: (target, key: string) => {
      if (key in target) return target[key];
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (!methods.has(key)) methods.set(key, () => {});
      return methods.get(key);
    },
  });
  return { getContext: () => context, style: {}, width: 0, height: 0 } as unknown as HTMLCanvasElement;
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('habitat illustrations', () => {
  it('shades the recorded dry quarter and removes the shade when it recovers without repainting terrain', () => {
    const sheets = vi.fn(surface);
    vi.stubGlobal('document', { createElement: sheets }); vi.stubGlobal('Path2D', class {});
    const sim = new Simulation(livingWorldConfig('wetlands', 11));
    const terrain = sim.world.terrain!, state = sim.checkpoint(), canvas = surface();
    const ctx = canvas.getContext('2d')!, areas: number[][] = [];
    ctx.fillRect = (x, y, w, h) => { if (w === terrain.width / 2 && h === terrain.height / 2) areas.push([x, y]); };
    const renderer = new CanvasRenderer(canvas), snapshot = sim.snapshot();
    renderer.resize(700, 420, 1); renderer.fit(snapshot);
    const options = { terrain, trails: false, perception: false, grid: false, labels: false, selectedId: null, follow: false, paused: true };
    for (const tick of [119, 120, 150, 240, 300]) {
      const environment = environmentAtTick(sim.config, tick);
      areas.length = 0;
      renderer.render({ ...snapshot, tick, environment }, options);
      if (environment.dryRegion) {
        expect(areas).toHaveLength(1);
        expect(regionAt({ x: areas[0][0] + 1, y: areas[0][1] + 1 }, terrain.width, terrain.height)).toBe(environment.dryRegion);
      } else expect(areas).toHaveLength(0);
    }
    expect(sheets).toHaveBeenCalledOnce();
    expect(sim.checkpoint()).toEqual(state);
  });
  it('uses the same pigment for each cosmetic seed and index regardless of draw order', () => {
    const samples = [3, 7, 91, 999].map(i => pigment(0xffffffff, i));
    expect([999, 91, 7, 3].map(i => pigment(0xffffffff, i))).toEqual([...samples].reverse());
    expect(new Set(samples).size).toBe(4);
    expect(samples.every(v => v >= 0 && v < 1)).toBe(true);
  });

  it('paints the landscape once through redraws and selection without changing either random stream', () => {
    const createElement = vi.fn(surface);
    vi.stubGlobal('document', { createElement });
    vi.stubGlobal('Path2D', class {});
    const sim = new Simulation(livingWorldConfig('wetlands', 0));
    const ecology = sim.random.state, genetics = sim.geneticsRandom!.state;
    const snapshot = sim.snapshot(), original = structuredClone(snapshot);
    const renderer = new CanvasRenderer(surface());
    renderer.resize(700, 420, 1); renderer.fit(snapshot);
    const options = { terrain: sim.world.terrain!, trails: false, perception: false, grid: false, labels: false, selectedId: null, follow: false, paused: true };
    renderer.render(snapshot, options, 0);
    const creature = snapshot.agents[0], screen = renderer.camera.worldToScreen(creature.x, creature.y);
    expect(renderer.pick(screen.x, screen.y, snapshot)).toBe(creature.id);
    renderer.camera.zoomAt(2, screen.x, screen.y);
    renderer.render(snapshot, { ...options, selectedId: creature.id, follow: true, reducedMotion: true }, 500);
    expect(renderer.camera.zoom).toBeGreaterThanOrEqual(1.65);
    const corner = renderer.camera.screenToWorld(0, 0);
    const opposite = renderer.camera.screenToWorld(renderer.camera.width, renderer.camera.height);
    const selectedAt = renderer.camera.worldToScreen(creature.x, creature.y);
    expect(corner.x).toBeGreaterThanOrEqual(0); expect(corner.y).toBeGreaterThanOrEqual(0);
    expect(opposite.x).toBeLessThanOrEqual(snapshot.config.world.width);
    expect(opposite.y).toBeLessThanOrEqual(snapshot.config.world.height);
    expect(selectedAt.x).toBeGreaterThan(0); expect(selectedAt.x).toBeLessThan(renderer.camera.width);
    expect(createElement).toHaveBeenCalledTimes(1);
    const sheet = createElement.mock.results[0].value as HTMLCanvasElement;
    expect(Math.max(sheet.width, sheet.height)).toBeLessThanOrEqual(2048);
    expect(snapshot).toEqual(original);
    expect([sim.random.state, sim.geneticsRandom!.state]).toEqual([ecology, genetics]);
    const next = new Simulation(livingWorldConfig('drylands', 0));
    renderer.render(next.snapshot(), { ...options, terrain: next.world.terrain! }, 1000);
    expect(createElement).toHaveBeenCalledTimes(2);
  });

  it('redraws revision changes and introduces selectable creatures between two frames of the same tick', () => {
    const sheets = vi.fn(surface);
    vi.stubGlobal('document', { createElement: sheets });
    vi.stubGlobal('Path2D', class {});
    const sim = new Simulation(livingWorldConfig('meadow', 19));
    const snapshot = sim.snapshot();
    const terrain = { ...sim.world.terrain!, revision: 0 };
    const renderer = new CanvasRenderer(surface());
    renderer.resize(700, 420, 1);
    renderer.fit(snapshot);
    const options = { terrain, trails: false, perception: false, grid: false, labels: false, selectedId: null, follow: false, paused: true };
    renderer.render(snapshot, options);
    terrain.revision++;
    const newcomer = { ...snapshot.agents[0], id: 999, x: 100, y: 100 };
    const edited = { ...snapshot, agents: [...snapshot.agents, newcomer] };
    renderer.render(edited, options);
    const screen = renderer.camera.worldToScreen(100, 100);
    expect(renderer.pick(screen.x, screen.y, edited)).toBe(999);
    renderer.render(edited, options);
    expect(sheets).toHaveBeenCalledTimes(2);
  });

  it('draws the current solid barriers after a paused placement and removal using the cached terrain sheet', () => {
    const sheets = vi.fn(surface);
    vi.stubGlobal('document', { createElement: sheets });
    vi.stubGlobal('Path2D', class {});
    const stone = vi.spyOn(habitatArt, 'drawStone');
    const sim = new Simulation(livingWorldConfig('meadow', 3));
    const snapshot = sim.snapshot();
    const renderer = new CanvasRenderer(surface());
    renderer.resize(700, 420, 1); renderer.fit(snapshot);
    const options = { terrain: sim.world.terrain!, trails: false, perception: false, grid: false, labels: false, selectedId: null, follow: false, paused: true };
    const added = { id: 999, x: 100, y: 100, radius: 9 };
    renderer.render({ ...snapshot, obstacles: [added] }, options);
    expect(stone).toHaveBeenCalledWith(expect.anything(), added, snapshot.config.seed);
    stone.mockClear();
    renderer.render({ ...snapshot, obstacles: [] }, options);
    expect(stone).not.toHaveBeenCalled();
    expect(sheets).toHaveBeenCalledOnce();
  });

  it('reports underlying terrain and rock clearance at the observed cell center', () => {
    const sim = new Simulation(livingWorldConfig('meadow', 1));
    const terrain = sim.world.terrain!, snapshot = sim.snapshot();
    const cell = terrain.cells.indexOf('grass');
    const x = (cell % terrain.cols + .5) * terrain.width / terrain.cols;
    const y = (Math.floor(cell / terrain.cols) + .5) * terrain.height / terrain.rows;
    const observe = (distance: number) => renderToStaticMarkup(createElement(LocalObservation, {
      cell, terrain, snapshot: { ...snapshot, obstacles: [{ id: 1, x: x + distance, y, radius: 9 }] },
    }));
    expect(observe(12)).toContain('Dry ground · Rock blocks cell center');
    expect(observe(14)).not.toContain('Rock blocks cell center');
  });
});
