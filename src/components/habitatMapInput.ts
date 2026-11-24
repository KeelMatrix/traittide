import type { GeneratedTerrain } from '../engine/Terrain';
import { MAX_BRUSH_CELLS } from '../engine/HabitatEdit';
import type { Camera } from '../rendering/Camera';
import { brushCells, extendStroke, habitatCell, type BrushSize } from '../rendering/HabitatBrush';

export interface HabitatMapTools {
  mode: 'brush' | 'inspect' | 'pan';
  size: BrushSize;
  busy: boolean;
  onApply(cells: number[]): void;
  onReject(message: string): void;
  onCursor(cell: number | null): void;
  onStroke?(cells: readonly number[]): void;
  onExit(): void;
}

export function bindHabitatMap(canvas: HTMLCanvasElement, camera: Camera, callbacks: {
  terrain(): GeneratedTerrain | null;
  tools(): HabitatMapTools | undefined;
  inspect(x: number, y: number): void;
  unfollow(): void;
  invalidate(): void;
  zoomChanged(): void;
}) {
  let cursor: number | null = null;
  let drag: { id: number; x: number; y: number; distance: number; lastCell: number | null; cells: Set<number>; rejected: boolean } | null = null;
  const setCursor = (cell: number | null) => {
    if (cell === cursor) return;
    cursor = cell;
    callbacks.tools()?.onCursor(cell);
    callbacks.invalidate();
  };
  const point = (event: MouseEvent) => {
    const bounds = canvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * camera.width / bounds.width, y: (event.clientY - bounds.top) * camera.height / bounds.height };
  };
  const observe = (event: PointerEvent) => {
    const grid = callbacks.terrain();
    if (!grid) return;
    const screen = point(event);
    const cell = habitatCell(grid, camera.screenToWorld(screen.x, screen.y));
    setCursor(cell);
    if (!drag || callbacks.tools()?.mode !== 'brush' || drag.rejected) return;
    if (cell === null) { drag.lastCell = null; return; }
    const count = drag.cells.size;
    drag.rejected = !extendStroke(drag.cells, grid, drag.lastCell ?? cell, cell, callbacks.tools()!.size, MAX_BRUSH_CELLS);
    drag.lastCell = cell;
    if (drag.cells.size !== count) callbacks.tools()?.onStroke?.([...drag.cells]);
    callbacks.invalidate();
  };
  const cancel = () => {
    const capture = drag?.id;
    drag = null;
    if (capture !== undefined) callbacks.tools()?.onStroke?.([]);
    if (capture !== undefined && canvas.hasPointerCapture(capture)) canvas.releasePointerCapture(capture);
    callbacks.invalidate();
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || drag || callbacks.tools()?.busy) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0, lastCell: null, cells: new Set(), rejected: false };
    canvas.setPointerCapture(event.pointerId);
    if (callbacks.tools()) { canvas.focus({ preventScroll: true }); observe(event); }
  };
  const move = (event: PointerEvent) => {
    if (drag && drag.id !== event.pointerId) return;
    const mode = callbacks.tools()?.mode;
    if (mode && mode !== 'pan') observe(event);
    if (!drag) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    drag.distance += Math.abs(dx) + Math.abs(dy);
    drag.x = event.clientX;
    drag.y = event.clientY;
    if ((!mode || mode === 'pan') && drag.distance > 3) {
      camera.pan(dx, dy);
      callbacks.unfollow();
      callbacks.invalidate();
    }
  };
  const up = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) return;
    const tools = callbacks.tools();
    if (tools?.mode === 'brush') {
      observe(event);
      if (drag.rejected) tools.onReject('A brush stroke can cover up to 64 cells. Try a shorter stroke or smaller brush.');
      else if (!drag.cells.size) tools.onReject('Choose a cell inside the habitat.');
      else tools.onApply([...drag.cells]);
    } else if (tools?.mode !== 'pan' && drag.distance < 5) {
      const { x, y } = point(event);
      callbacks.inspect(x, y);
    }
    cancel();
  };
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    if (drag) return;
    const { x, y } = point(event);
    camera.zoomAt(Math.exp(-event.deltaY * .001), x, y);
    callbacks.zoomChanged();
    callbacks.invalidate();
  };
  const focus = () => {
    const grid = callbacks.terrain();
    if (grid && callbacks.tools() && cursor === null) setCursor(habitatCell(grid, { x: camera.x, y: camera.y }) ?? Math.floor(grid.rows / 2) * grid.cols + Math.floor(grid.cols / 2));
  };
  const keys = (event: KeyboardEvent) => {
    const tools = callbacks.tools(), grid = callbacks.terrain();
    if (!tools || !grid) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (drag) cancel();
      else tools.onExit();
      return;
    }
    if (drag || tools.busy) return;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!(event.key in arrows) && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    focus();
    if (cursor === null) return;
    const cw = grid.width / grid.cols, ch = grid.height / grid.rows;
    if (event.key in arrows) {
      const [dx, dy] = arrows[event.key];
      if (tools.mode === 'pan') {
        camera.pan(-dx * cw * camera.zoom, -dy * ch * camera.zoom);
        callbacks.unfollow();
      } else {
        const col = Math.min(grid.cols - 1, Math.max(0, cursor % grid.cols + dx));
        const row = Math.min(grid.rows - 1, Math.max(0, Math.floor(cursor / grid.cols) + dy));
        setCursor(row * grid.cols + col);
        const screen = camera.worldToScreen((col + .5) * cw, (row + .5) * ch);
        const margin = Math.min(camera.width, camera.height, cw * camera.zoom) / 2;
        camera.pan(Math.max(margin, Math.min(camera.width - margin, screen.x)) - screen.x,
          Math.max(margin, Math.min(camera.height - margin, screen.y)) - screen.y);
      }
    } else if (tools.mode === 'brush') tools.onApply(brushCells(grid, cursor, tools.size));
    else if (tools.mode === 'inspect') {
      const screen = camera.worldToScreen((cursor % grid.cols + .5) * cw, (Math.floor(cursor / grid.cols) + .5) * ch);
      callbacks.inspect(screen.x, screen.y);
    }
    callbacks.invalidate();
  };
  const leave = () => { if (!drag && document.activeElement !== canvas) setCursor(null); };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('lostpointercapture', cancel);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('focus', focus);
  canvas.addEventListener('keydown', keys);
  canvas.addEventListener('wheel', wheel, { passive: false });
  return {
    setTarget(cell: number | null) { if (!drag) cursor = cell; },
    brush() {
      const tools = callbacks.tools(), grid = callbacks.terrain();
      if (!tools || tools.mode === 'pan' || !grid) return undefined;
      return { cells: drag?.cells.size ? [...drag.cells] : cursor !== null ? brushCells(grid, cursor, tools.mode === 'brush' ? tools.size : 1) : [], rejected: !!drag?.rejected };
    },
    cancel,
    dispose() {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('lostpointercapture', cancel);
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('focus', focus);
      canvas.removeEventListener('keydown', keys);
      canvas.removeEventListener('wheel', wheel);
    },
  };
}
