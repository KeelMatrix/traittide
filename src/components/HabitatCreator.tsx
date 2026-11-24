import { useEffect, useRef, useState } from 'react';
import { Hand, MousePointer2, Paintbrush, Redo2, Undo2 } from 'lucide-react';
import type { HabitatEdit } from '../engine/HabitatEdit';
import type { GeneratedTerrain } from '../engine/Terrain';
import type { SimulationSnapshot, Species } from '../engine/types';
import { habitatCell, type BrushSize } from '../rendering/HabitatBrush';
import { applyHabitatEdit, beginHabitatEdit, endHabitatEdit, redoHabitatEdit, setHabitatEnvironment, undoHabitatEdit } from '../store';
import type { WorkerStatus } from '../workers/protocol';
import type { HabitatMapTools } from './habitatMapInput';

const tools: Record<HabitatEdit['tool'], { name: string; hint: string }> = {
  water: { name: 'Deep water', hint: 'Flood empty ground to make an impassable pond. Occupied cells reject the whole stroke.' },
  crossing: { name: 'Shallow crossing', hint: 'Create a slow, traversable ford through a pond or channel.' },
  ground: { name: 'Dry ground', hint: 'Replace the surface with grass that creatures can walk across at normal speed.' },
  plant: { name: 'Plant food', hint: 'Plant a food site at each selected cell center. Feeding consumes its reserve and it regrows over time.' },
  'remove-plant': { name: 'Remove plants', hint: 'Remove food sites rooted in these cells.' },
  rock: { name: 'Place rock', hint: 'Place a solid rock at each cell center. Creatures must move around it.' },
  'remove-rock': { name: 'Remove rocks', hint: 'Remove rocks centered in these cells to open a route.' },
  introduce: { name: 'Introduce creature', hint: 'Introduce one creature of the selected species per cell. Introductions are recorded separately from births.' },
  sanctuary: { name: 'Mark sanctuary', hint: 'This sandbox rule protects prey inside marked cells from hunting. Aging, starvation, reproduction and competition for food continue.' },
  'erase-sanctuary': { name: 'Erase sanctuary', hint: 'Remove hunting protection from these cells.' },
};
export function useHabitatEditor(editing: boolean, unfollow: () => void) {
  const [mode, setMode] = useState<HabitatMapTools['mode']>('brush');
  const [tool, setTool] = useState<HabitatEdit['tool']>('water');
  const [size, setSize] = useState<BrushSize>(1);
  const [species, setSpecies] = useState<Species>('forager');
  const [cursor, setCursor] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const pending = useRef(false);
  const reject = (text: string) => setFeedback({ error: true, text });
  const run = async (operation: () => Promise<unknown>, message: string) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFeedback(null);
    try { await operation(); setFeedback({ error: false, text: message }); }
    catch (error) { reject(error instanceof Error ? error.message : 'The edit could not be applied.'); }
    finally { pending.current = false; setBusy(false); }
  };
  const leave = () => { void run(endHabitatEdit, 'Editing finished. The habitat is paused.'); };
  const enter = () => {
    unfollow();
    setMode('brush');
    void run(beginHabitatEdit, 'Habitat paused for editing.');
  };
  const map: HabitatMapTools | undefined = editing ? {
    mode, busy, size, onCursor: setCursor, onReject: reject, onExit: leave,
    onApply(cells) {
      const edit: HabitatEdit = tool === 'introduce' ? { tool, species, cells } : { tool, cells };
      void run(() => applyHabitatEdit(edit), `${tools[tool].name} applied to ${cells.length} ${cells.length === 1 ? 'cell' : 'cells'}.`);
    },
  } : undefined;
  return { enter, leave, run, map, mode, setMode, tool, setTool, size, setSize, species, setSpecies, cursor, busy, feedback };
}
type Editor = ReturnType<typeof useHabitatEditor>;

export function HabitatCreator({ editor, status, snapshot }: { editor: Editor; status: WorkerStatus; snapshot: SimulationSnapshot }) {
  const { run, busy, mode, tool } = editor;
  const regeneration = snapshot.config.resources.regeneration;
  const [rate, setRate] = useState(String(regeneration));
  useEffect(() => setRate(String(regeneration)), [regeneration]);
  return <section className="lw-creator" aria-label="Habitat creator">
    <h2>Edit habitat</h2>
    <div className="lw-modes" aria-label="Map interaction">
      {([{ key: 'brush', label: 'Brush', Icon: Paintbrush }, { key: 'inspect', label: 'Inspect', Icon: MousePointer2 }, { key: 'pan', label: 'Pan', Icon: Hand }] as const).map(({ key, label, Icon }) =>
        <button key={key} className="lw-secondary" aria-pressed={mode === key} disabled={busy} onClick={() => editor.setMode(key)}><Icon size={13}/>{label}</button>)}
    </div>
    {mode === 'brush' && <>
      <div className="lw-palette">
        <label>Habitat tool<select disabled={busy} value={tool} onChange={event => editor.setTool(event.target.value as HabitatEdit['tool'])}>{Object.entries(tools).map(([id, t]) => <option key={id} value={id}>{t.name}</option>)}</select></label>
        <label>Brush size<select disabled={busy} value={editor.size} onChange={event => editor.setSize(Number(event.target.value) as BrushSize)}>{[1, 3, 5].map(n => <option key={n} value={n}>{n} × {n}</option>)}</select></label>
        {tool === 'introduce' && <label>Creature species<select disabled={busy} value={editor.species} onChange={event => editor.setSpecies(event.target.value as Species)}>
          <option value="forager">Hare · forager</option><option value="cooperator">Badger · cooperator</option><option value="hunter">Fox · hunter</option><option value="random">Beetle · wanderer</option>
        </select></label>}
      </div><p className="lw-rule">{tools[tool].hint}</p>
    </>}
    <p className="lw-map-instructions" id="habitat-map-instructions">{mode === 'brush' ? 'Drag on the map and release to apply one stroke. With the map focused, use arrows to choose a cell and Enter to apply. Escape cancels a stroke or finishes editing.' :
      mode === 'pan' ? 'Drag the map or focus it and use the arrow keys to pan.' : 'Click a creature to inspect it. You can also use Inspect a creature below.'}</p>
    <div className="lw-edit-history">
      <button className="lw-secondary" aria-label="Undo edit" disabled={busy || !status.canUndo} onClick={() => void run(undoHabitatEdit, 'Edit undone.')}><Undo2 size={14}/> Undo</button>
      <button className="lw-secondary" aria-label="Redo edit" disabled={busy || !status.canRedo} onClick={() => void run(redoHabitatEdit, 'Edit restored.')}><Redo2 size={14}/> Redo</button>
    </div>
    <details className="lw-edit-details"><summary>Food regrowth</summary><form className="lw-palette" onSubmit={event => {
      event.preventDefault();
      void run(() => setHabitatEnvironment({ regeneration: Number(rate) }), 'Food regrowth updated.');
    }}>
      <label>Food regeneration<input type="number" min="0" max="10" step="any" required value={rate} onChange={event => setRate(event.target.value)}/></label>
      <button className="lw-secondary" disabled={busy || Number(rate) === regeneration}>Apply regrowth</button>
    </form></details>
    <details className="lw-edit-details"><summary>Try your first pond</summary><ol>
      <li>Paint deep water on an empty patch, then lay a shallow crossing through it.</li>
      <li>Plant food on dry ground. Introduce a hare nearby or inspect an existing creature.</li>
      <li>Resume to watch creatures move and feed. Name your habitat and choose Save world.</li>
    </ol></details>
  </section>;
}

export function LocalObservation({ cell, terrain, snapshot }: { cell: number; terrain: GeneratedTerrain; snapshot: SimulationSnapshot }) {
  const { cols } = terrain, col = cell % cols, row = Math.floor(cell / cols);
  const local = (point: { x: number; y: number }) => {
    const at = habitatCell(terrain, point);
    return at !== null && Math.abs(at % cols - col) <= 1 && Math.abs(Math.floor(at / cols) - row) <= 1;
  };
  const food = snapshot.food.filter(local);
  const kind = terrain.cells[cell];
  const center = { x: (col + .5) * terrain.width / cols, y: (row + .5) * terrain.height / terrain.rows };
  const rock = snapshot.obstacles.some(o => (o.x - center.x) ** 2 + (o.y - center.y) ** 2 < (o.radius + 4) ** 2);
  const ground = { water: 'Deep water · blocked', shallow: 'Shallow crossing · slow', rough: 'Rough ground · slow',
    fertile: 'Fertile ground', grass: 'Dry ground' }[kind];
  return <div className="lw-observed" aria-label="Local observation">
    <strong>Cell {col + 1}, {row + 1}</strong>
    <span>{ground}{rock ? ' · Rock blocks cell center' : ''}{terrain.sanctuary?.includes(cell) ? ' · Sanctuary' : ''}</span>
    <p>Within one cell · {snapshot.agents.filter(local).length} creatures · {food.length} food sites · {Math.round(food.reduce((sum, site) => sum + site.amount, 0))} food energy</p>
  </div>;
}
