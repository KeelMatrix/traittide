import { useEffect, useRef } from 'react';
import { Compass, Maximize, Minus, Plus } from 'lucide-react';
import type { SimulationSnapshot } from '../engine/types';
import { type GeneratedTerrain } from '../engine/Terrain';
import type { HabitatTool } from '../engine/HabitatEdit';
import { CanvasRenderer } from '../rendering/CanvasRenderer';
import { bindHabitatMap, type HabitatMapTools } from './habitatMapInput';

export { toolNames } from './RescueOutcome';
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

export function RescueHabitat({ snapshot, terrain, tools, activeCell, paused, onSelect, selectedId, invalidTarget, activeTool }: {
  activeTool: string | null; snapshot: SimulationSnapshot; terrain: GeneratedTerrain; tools: HabitatMapTools; activeCell: number | null; paused: boolean; selectedId: number | null; invalidTarget: boolean; onSelect(id: number | null): void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null);
  const latest = useRef({ snapshot, terrain, tools, activeCell, paused, onSelect, selectedId, invalidTarget });
  latest.current = { snapshot, terrain, tools, activeCell, paused, onSelect, selectedId, invalidTarget };
  const handle = useRef<CanvasRenderer | null>(null), redraw = useRef<() => void>(() => {});
  const inputRef = useRef<ReturnType<typeof bindHabitatMap> | null>(null);
  useEffect(() => {
    const node = canvas.current!, parent = host.current!, renderer = new CanvasRenderer(node);
    handle.current = renderer;
    let frame = 0;
    const invalidate = () => { if (!frame) frame = requestAnimationFrame(draw); };
    function draw() {
      frame = 0;
      const view = latest.current, brush = inputRef.current?.brush();
      renderer.render(view.snapshot, { terrain: view.terrain, trails: false, perception: false, grid: false, labels: false,
        selectedId: view.selectedId, markEdiblePlants: true, follow: false, paused: view.paused, reducedMotion: true,
        brush: view.tools.mode === 'brush' && brush?.cells.length ? { cells: brush.cells, rejected: brush.rejected || view.invalidTarget }
          : view.activeCell !== null && view.tools.mode === 'brush' ? { cells: [view.activeCell], rejected: view.invalidTarget } : undefined });
    }
    const fit = () => {
      renderer.resize(parent.clientWidth, parent.clientHeight);
      renderer.fit(latest.current.snapshot); invalidate();
    };
    const resize = new ResizeObserver(fit); resize.observe(parent); fit();
    const input = bindHabitatMap(node, renderer.camera, { terrain: () => latest.current.terrain, tools: () => latest.current.tools,
      inspect(x,y) { const id = renderer.pick(x,y,latest.current.snapshot); latest.current.onSelect(id); },
      unfollow() {}, invalidate, zoomChanged: invalidate });
    inputRef.current = input; redraw.current = invalidate;
    return () => { resize.disconnect(); input.dispose(); cancelAnimationFrame(frame); handle.current = null; inputRef.current = null; redraw.current = () => {}; };
  }, []);
  useEffect(() => { inputRef.current?.setTarget(activeCell); redraw.current(); }, [snapshot,terrain,paused,activeCell,selectedId,invalidTarget]);
  useEffect(() => { inputRef.current?.cancel(); }, [tools.mode,tools.size,activeTool]);
  function zoom(factor: number) {
    const cam = handle.current?.camera;
    if (cam) { cam.zoomAt(factor,cam.width/2,cam.height/2); redraw.current(); }
  }
  return <div className="rescue-map" ref={host}>
    <canvas ref={canvas} role="application" aria-label="Rescue habitat map" tabIndex={0} aria-describedby="rescue-map-help"/>
    <div className="rescue-compass" aria-hidden="true"><Compass size={14}/> N</div>
    <span className="rescue-food-key"><i aria-hidden="true"/>{snapshot.food.length ? snapshot.food.length+' edible '+(snapshot.food.length===1?'patch':'patches') : 'No edible patches'}</span>
    <div className="rescue-map-zoom">
      <button aria-label="Zoom out" onClick={() => zoom(.8)}><Minus size={15}/></button>
      <button aria-label="Zoom in" onClick={() => zoom(1.25)}><Plus size={15}/></button>
      <button aria-label="Fit habitat" onClick={() => { handle.current?.fit(snapshot); redraw.current(); }}><Maximize size={14}/></button>
    </div>
  </div>;
}
