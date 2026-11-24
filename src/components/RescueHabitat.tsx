import { useEffect, useRef, useState } from 'react';
import { Compass, Maximize, Minus, Plus } from 'lucide-react';
import type { SimulationSnapshot } from '../engine/types';
import { cellAt, waterContact, type GeneratedTerrain } from '../engine/Terrain';
import type { HabitatTool } from '../engine/HabitatEdit';
import { CanvasRenderer } from '../rendering/CanvasRenderer';
import { bindHabitatMap, type HabitatMapTools } from './habitatMapInput';

export const toolNames: Record<HabitatTool | 'regeneration', string> = {
  plant: 'Plant food', 'remove-plant': 'Remove plants', sanctuary: 'Mark sanctuary', 'erase-sanctuary': 'Erase sanctuary',
  crossing: 'Lay shallow crossing', ground: 'Paint dry ground', water: 'Paint deep water', rock: 'Place rock',
  'remove-rock': 'Remove rock', introduce: 'Introduce creature', regeneration: 'Set food regrowth',
};
export const toolNotes: Record<HabitatTool | 'regeneration', string> = {
  plant: 'Add a food plant with a full reserve on clear land. Creatures can feed here.',
  'remove-plant': 'Remove food plants rooted in the chosen cells.',
  sanctuary: 'Mark cells where prey cannot be hunted. Food competition, aging and starvation continue.',
  'erase-sanctuary': 'Allow hunting in previously protected cells.',
  crossing: 'Paint traversable shallow water. For shoreline restoration, choose deep water from the starting map.',
  ground: 'Replace these cells with traversable dry ground.',
  water: 'Create impassable deep water on unoccupied cells.',
  rock: 'Place a movement barrier on clear ground.',
  'remove-rock': 'Remove rocks centered in these cells.',
  introduce: 'Introduce one creature per cell. Introductions are counted separately from births and founding families.',
  regeneration: 'Change the base food refill rate for all sites. Biome, season and regional modifiers still apply.',
};

export function suggestedCell(snapshot: SimulationSnapshot, terrain: GeneratedTerrain, tool: HabitatTool) {
  const foods = new Set(snapshot.food.map(f => cellAt(terrain, f.x, f.y)));
  const rocks = new Set(snapshot.obstacles.map(r => cellAt(terrain, r.x, r.y)));
  const marked = new Set(terrain.sanctuary);
  const center = (i: number) => ({ x: (i % terrain.cols + .5) * terrain.width / terrain.cols, y: (Math.floor(i / terrain.cols) + .5) * terrain.height / terrain.rows });
  // Prefer the interior, where the canvas and ordinary keyboard map both begin.
  const mid = { x: terrain.width / 2, y: terrain.height / 2 };
  let best = -1, distance = Infinity;
  for (let i = 0; i < terrain.cells.length; i++) {
    const p = center(i), d = (p.x-mid.x) ** 2 + (p.y-mid.y) ** 2;
    if (d >= distance) continue;
    let suits: boolean;
    switch (tool) {
      case 'crossing': suits = terrain.cells[i] === 'water'; break;
      case 'ground': suits = terrain.cells[i] !== 'grass'; break;
      case 'remove-rock': suits = rocks.has(i); break;
      case 'remove-plant': suits = foods.has(i); break;
      case 'sanctuary': suits = !marked.has(i) && terrain.cells[i] !== 'water'; break;
      case 'erase-sanctuary': suits = marked.has(i); break;
      case 'water': suits = !foods.has(i) && !rocks.has(i) && terrain.cells[i] !== 'water' && !snapshot.agents.some(a => cellAt(terrain,a.x,a.y) === i); break;
      default:
        suits = waterContact(terrain, p, 0, 0, tool === 'rock' ? 11 : 4) === 1 &&
          snapshot.obstacles.every(o => (p.x-o.x) ** 2 + (p.y-o.y) ** 2 > (o.radius + 12) ** 2) &&
          (tool === 'introduce' || !foods.has(i)) && (tool !== 'rock' || snapshot.agents.every(a => (p.x-a.x) ** 2 + (p.y-a.y) ** 2 > 14 ** 2));
    }
    if (suits) { best = i; distance = d; }
  }
  return best;
}

export function RescueHabitat({ snapshot, terrain, tools, activeCell, paused, onSelect }: {
  snapshot: SimulationSnapshot; terrain: GeneratedTerrain; tools: HabitatMapTools; activeCell: number | null; paused: boolean; onSelect(id: number | null): void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null);
  const latest = useRef({ snapshot, terrain, tools, activeCell, paused, onSelect });
  latest.current = { snapshot, terrain, tools, activeCell, paused, onSelect };
  const handle = useRef<CanvasRenderer | null>(null), redraw = useRef<() => void>(() => {});
  const inputRef = useRef<ReturnType<typeof bindHabitatMap> | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const selection = useRef(selected); selection.current = selected;
  useEffect(() => {
    const node = canvas.current!, parent = host.current!, renderer = new CanvasRenderer(node);
    handle.current = renderer;
    let frame = 0;
    const invalidate = () => { if (!frame) frame = requestAnimationFrame(draw); };
    function draw() {
      frame = 0;
      const view = latest.current, brush = inputRef.current?.brush();
      renderer.render(view.snapshot, { terrain: view.terrain, trails: false, perception: false, grid: false, labels: false,
        selectedId: selection.current, follow: false, paused: view.paused, reducedMotion: true,
        brush: brush?.cells.length ? brush : view.activeCell !== null && view.tools.mode === 'brush' ? { cells: [view.activeCell], rejected: false } : undefined });
    }
    const fit = () => {
      renderer.resize(parent.clientWidth, parent.clientHeight);
      renderer.fit(latest.current.snapshot); invalidate();
    };
    const resize = new ResizeObserver(fit); resize.observe(parent); fit();
    const input = bindHabitatMap(node, renderer.camera, { terrain: () => latest.current.terrain, tools: () => latest.current.tools,
      inspect(x,y) { const id = renderer.pick(x,y,latest.current.snapshot); setSelected(id); latest.current.onSelect(id); },
      unfollow() {}, invalidate, zoomChanged: invalidate });
    inputRef.current = input; redraw.current = invalidate;
    return () => { resize.disconnect(); input.dispose(); cancelAnimationFrame(frame); handle.current = null; inputRef.current = null; redraw.current = () => {}; };
  }, []);
  useEffect(() => { redraw.current(); }, [snapshot,terrain,paused,activeCell,selected]);
  useEffect(() => { inputRef.current?.cancel(); }, [tools.mode,tools.size]);
  function zoom(factor: number) {
    const cam = handle.current?.camera;
    if (cam) { cam.zoomAt(factor,cam.width/2,cam.height/2); redraw.current(); }
  }
  return <div className="rescue-map" ref={host}>
    <canvas ref={canvas} role="application" aria-label="Rescue habitat map" tabIndex={0} aria-describedby="rescue-map-help"/>
    <div className="rescue-compass" aria-hidden="true"><Compass size={14}/> N</div>
    <div className="rescue-map-zoom">
      <button aria-label="Zoom out" onClick={() => zoom(.8)}><Minus size={15}/></button>
      <button aria-label="Zoom in" onClick={() => zoom(1.25)}><Plus size={15}/></button>
      <button aria-label="Fit habitat" onClick={() => { handle.current?.fit(snapshot); redraw.current(); }}><Maximize size={14}/></button>
    </div>
  </div>;
}
