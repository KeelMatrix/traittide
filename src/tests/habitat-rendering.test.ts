import { afterEach, describe, expect, it, vi } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { livingWorldConfig } from '../experiments/livingWorld';
import { CanvasRenderer } from '../rendering/CanvasRenderer';
import { pigment } from '../rendering/HabitatArt';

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

afterEach(() => vi.unstubAllGlobals());

describe('habitat illustrations', () => {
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
});
