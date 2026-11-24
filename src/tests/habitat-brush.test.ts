import { describe, expect, it, vi } from 'vitest';
import { bindHabitatMap, type HabitatMapTools } from '../components/habitatMapInput';
import { Camera } from '../rendering/Camera';
import { brushCells } from '../rendering/HabitatBrush';
import type { GeneratedTerrain } from '../engine/Terrain';

const grid: GeneratedTerrain = { version: 1, biome: 'meadow', seed: 1, id: 'test', cols: 40, rows: 24,
  width: 960, height: 576, cells: Array(960).fill('grass') };
function setup() {
  const canvas = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 50, top: 32, width: 480, height: 320 }),
    setPointerCapture() {}, hasPointerCapture: () => false, focus() {},
  }) as unknown as HTMLCanvasElement;
  const camera = new Camera();
  camera.resize(480, 320);
  camera.fit(960, 576);
  camera.zoomAt(1.6, 70, 70);
  camera.pan(-17, 9);
  const applied = vi.fn(), rejected = vi.fn(), exit = vi.fn(), invalidate = vi.fn(), inspect = vi.fn();
  const tools: HabitatMapTools = { mode: 'brush', size: 1, busy: false, onCursor() {}, onApply: applied, onReject: rejected, onExit: exit };
  const map = bindHabitatMap(canvas, camera, { terrain: () => grid, tools: () => tools, invalidate, inspect, unfollow() {}, zoomChanged() {} });
  const pointer = (event: string, cell: number) => {
    const screen = camera.worldToScreen((cell % grid.cols + .5) * 24, (Math.floor(cell / grid.cols) + .5) * 24);
    canvas.dispatchEvent(Object.assign(new Event(event), { button: 0, pointerId: 1, clientX: screen.x + 50, clientY: screen.y + 32 }));
  };
  const key = (key: string) => canvas.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key }));
  return { tools, map, camera, pointer, key, applied, rejected, exit, inspect };
}
describe('habitat map gestures', () => {
  it('uses the panned, zoomed cell and submits a contiguous stroke only on release', () => {
    const h = setup();
    h.pointer('pointerdown', 262);
    h.pointer('pointermove', 265);
    expect(h.applied).not.toHaveBeenCalled();
    expect(h.map.brush()?.cells).toEqual([262, 263, 264, 265]);
    h.pointer('pointerup', 264);
    expect(h.applied.mock.calls).toEqual([[[262, 263, 264, 265]]]);
    expect(h.inspect).not.toHaveBeenCalled();
    h.map.dispose();
  });
  it('clips at map edges and rejects an oversized stroke in full', () => {
    expect(brushCells(grid, 0, 3)).toEqual([0, 1, 40, 41]);
    const h = setup();
    h.tools.size = 5;
    h.pointer('pointerdown', 245);
    h.pointer('pointerup', 270);
    expect(h.applied).not.toHaveBeenCalled();
    expect(h.rejected).toHaveBeenCalledWith(expect.stringContaining('64'));
    h.map.dispose();
  });
  it('cancels pending pointer edits, supports keyboard placement, and keeps inspect and pan separate', () => {
    const h = setup();
    h.pointer('pointerdown', 200);
    h.key('Escape');
    h.pointer('pointerup', 220);
    expect(h.applied).not.toHaveBeenCalled();
    expect(h.exit).not.toHaveBeenCalled();
    h.key('ArrowRight');
    h.key('Enter');
    expect(h.applied.mock.calls).toEqual([[[201]]]);
    h.tools.mode = 'inspect';
    h.key('Enter');
    expect(h.inspect).toHaveBeenCalledOnce();
    h.tools.mode = 'pan';
    const old = h.camera.x;
    h.key('ArrowRight');
    expect(h.camera.x).toBeGreaterThan(old);
    h.key('Escape');
    expect(h.exit).toHaveBeenCalledOnce();
    expect(h.applied).toHaveBeenCalledOnce();
    h.map.dispose();
  });
});
